// auth.js — pico-client-auth: JWT authentication with RBAC
import { dep } from '../versions.js';

export default {
  name: 'auth',
  description: 'JWT authentication and role-based access control',

  matches(config) {
    return config.modules.includes('auth');
  },

  generate(config) {
    const pkg = config.packageName;
    const hasFastapi = config.modules.includes('fastapi');

    const files = {};

    // Only generate controller decorator example if fastapi is also selected
    if (hasFastapi) {
      files[`${pkg}/secure_controller.py`] = `from pico_client_auth import allow_anonymous, requires_role
from pico_fastapi import controller, get

from ${pkg}.services import ExampleService


@controller(prefix="/api/secure", tags=["Secure"])
class SecureController:
    def __init__(self, service: ExampleService):
        self.service = service

    @get("/greet/{name}")
    @requires_role("user")
    async def greet(self, name: str):
        message = self.service.greet(name)
        return {"message": message}

    @get("/health")
    @allow_anonymous
    async def health(self):
        return {"status": "ok"}
`;
    }

    // The client must name the issuer that actually signs: the embedded server,
    // else the pico-auth container, else an external one the user fills in.
    // Pico issuers sign post-quantum, so refuse anything else; an external one
    // keeps the library default, which also accepts RS256.
    let issuer = 'http://localhost:8081';
    let audience = 'my-api';
    let picoIssuer = true;
    if (config.modules.includes('server-auth')) {
      issuer = 'http://localhost:8000';
      audience = config.projectName;
    } else if (config.includeAuthServer) {
      issuer = 'http://localhost:8100';
      audience = config.projectName;
    } else {
      picoIssuer = false;
    }
    const pqOnly = picoIssuer ? '  accepted_algorithms: ["ML-DSA-87"]\n' : '';

    const result = {
      files,
      dependencies: [dep('pico-client-auth')],
      requirements: ['pico-client-auth'],
      yaml: `\nauth_client:\n  enabled: true\n  issuer: "${issuer}"\n  audience: "${audience}"\n${pqOnly}`,
    };

    return result;
  },
};
