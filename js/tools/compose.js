// compose.js — Docker Compose, optionally with pico-auth and Redis

// pico-auth reads its settings from this file only; environment variables
// reach it through ${ENV:...} placeholders.
const authConfig = (audience) => `auth:
  data_dir: "/root/.pico-auth"
  issuer: "http://localhost:8100"
  audience: "${audience}"
  algorithm: "ML-DSA-87"
  auto_create_admin: true
  admin_email: "admin@pico.local"
  admin_password: "\${ENV:AUTH_ADMIN_PASSWORD}"

database:
  url: "sqlite+aiosqlite:////root/.pico-auth/auth.db"

auth_client:
  enabled: true
  issuer: "http://localhost:8100"
  audience: "${audience}"
  accepted_algorithms: ["ML-DSA-87"]

fastapi:
  title: "Pico Auth API"
  version: "0.4.0"
`;

export default {
  name: 'compose',
  description: 'Docker Compose with app service and optional pico-auth + Redis',

  matches(config) {
    return config.includeCompose === true;
  },

  generate(config) {
    const hasFastapi = config.modules.includes('fastapi');
    const hasCelery = config.modules.includes('celery');
    const hasAuth = config.includeAuthServer === true;
    const appPort = hasFastapi ? 8000 : 8080;

    // A client of the pico-auth container shares its network, so the issuer is
    // http://localhost:8100 for both: over plain http pico-client-auth only
    // fetches keys from localhost. An embedded server-auth is its own issuer.
    const sharesAuthNetwork = hasAuth
      && config.modules.includes('auth')
      && !config.modules.includes('server-auth');

    let services = `services:\n`;

    // Redis (for Celery broker)
    if (hasCelery) {
      services += `
  redis:
    image: redis:7-alpine
    ports:
      - "6379:6379"
    healthcheck:
      test: ["CMD", "redis-cli", "ping"]
      interval: 5s
      timeout: 3s
      retries: 5
`;
    }

    // pico-auth server
    if (hasAuth) {
      const appPortLine = sharesAuthNetwork ? `\n      - "${appPort}:${appPort}"` : '';
      services += `
  auth:
    image: ghcr.io/dperezcabrera/pico-auth:0.4.0
    ports:
      - "8100:8100"${appPortLine}
    environment:
      AUTH_ADMIN_PASSWORD: "\${AUTH_ADMIN_PASSWORD:?set AUTH_ADMIN_PASSWORD}"
    volumes:
      - ./auth.yaml:/app/application.yaml:ro
      - auth-data:/root/.pico-auth
    healthcheck:
      test: ["CMD", "python", "-c", "import urllib.request; urllib.request.urlopen('http://localhost:8100/api/v1/auth/jwks')"]
      interval: 5s
      timeout: 3s
      retries: 10
`;
    }

    // App environment
    const envLines = [];
    if (hasCelery) {
      envLines.push(`      CELERY__BROKER_URL: "redis://redis:6379/0"`);
      envLines.push(`      CELERY__BACKEND_URL: "redis://redis:6379/1"`);
    }

    const envBlock = envLines.length > 0
      ? `\n    environment:\n${envLines.join('\n')}`
      : '';

    // App depends_on
    const deps = [];
    if (hasAuth) deps.push(`      auth:\n        condition: service_healthy`);
    if (hasCelery) deps.push(`      redis:\n        condition: service_healthy`);
    const dependsOn = deps.length > 0
      ? `\n    depends_on:\n${deps.join('\n')}`
      : '';

    const network = sharesAuthNetwork
      ? `\n    network_mode: "service:auth"`
      : `\n    ports:\n      - "${appPort}:${appPort}"`;

    services += `
  app:
    build: .${network}${envBlock}${dependsOn}
`;

    // Celery worker service
    if (hasCelery) {
      const pkg = config.packageName;
      services += `
  worker:
    build: .
    command: celery -A ${pkg}.worker:celery_app worker --loglevel=info
    environment:
      CELERY__BROKER_URL: "redis://redis:6379/0"
      CELERY__BACKEND_URL: "redis://redis:6379/1"
    depends_on:
      redis:
        condition: service_healthy
`;
    }

    // Volumes
    const volumeLines = [];
    if (hasAuth) {
      volumeLines.push('  auth-data:');
    }
    const volumes = volumeLines.length > 0
      ? `\nvolumes:\n${volumeLines.join('\n')}\n`
      : '';

    const files = { 'docker-compose.yml': services + volumes };
    if (hasAuth) files['auth.yaml'] = authConfig(config.projectName);

    return { files };
  },
};
