// tests.js — Test scaffold with conftest

import { dep } from '../versions.js';

export default {
  name: 'tests',
  description: 'pytest test scaffold with fixtures',

  matches(config) {
    return config.includeTests === true;
  },

  generate(config, contributions) {
    const pkg = config.packageName;
    const hasFastapi = config.modules.includes('fastapi');

    let conftest = `import pytest
from pico_ioc import YamlTreeSource, configuration
`;

    // Explicit list: pico-testing turns plugin auto-discovery off in tests, so
    // the composition does not depend on what else is installed in the venv.
    // Taken from what the module tools declare: tests.js is registered after them.
    const picoModules = contributions
      .flatMap((c) => c.requirements ?? [])
      .filter((r) => r.startsWith('pico-'))
      .map((r) => r.replace(/\[.*\]$/, '').replaceAll('-', '_'));
    const modules = [pkg, ...picoModules]
      .map((m) => `    "${m}",\n`)
      .join('');

    conftest += `
MODULES = [
${modules}]


@pytest.fixture
def container(make_container):
    config = configuration(YamlTreeSource("application.yaml"))
    return make_container(*MODULES, config=config, boot=True)
`;

    if (hasFastapi) {
      conftest += `

@pytest.fixture
def client(container, make_client):
    return make_client(container)
`;
    }

    const testApp = `from ${pkg}.services import ExampleService


def test_greet(container):
    service = container.get(ExampleService)
    assert service.greet("world").startswith("Hello world")
`;

    return {
      devDependencies: ['"pytest>=8"', dep('pico-testing')],
      files: {
        'tests/__init__.py': '',
        'tests/conftest.py': conftest,
        'tests/test_app.py': testApp,
      },
    };
  },
};
