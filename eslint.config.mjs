import { config } from '@n8n/node-cli/eslint';

import { e2eOverrides } from './eslint.e2e.mjs';

export default [...config, e2eOverrides];
