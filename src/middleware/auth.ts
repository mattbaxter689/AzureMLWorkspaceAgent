import { bearerAuth } from "hono/bearer-auth";

import { envConfig } from "../config/env_config";

// shared-secret bearer auth for /api/*. /health stays open for probes
export const apiAuth = bearerAuth({ token: envConfig.API_KEY });
