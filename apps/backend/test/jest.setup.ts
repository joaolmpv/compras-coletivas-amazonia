import 'dotenv/config';

// E7 (rate limiting) -- afrouxa os limites pro resto do e2e (que cria
// muitas contas via /auth/cadastro+/auth/login em sequencia rapida,
// dentro da MESMA instancia de app/ThrottlerStorage por arquivo de
// teste) nao comecar a receber 429 por acidente. O teste dedicado de
// rate limiting (test/rate-limiting.e2e-spec.ts) reaperta esses mesmos
// valores antes de rodar, exatamente pra testar o 429 de verdade.
process.env.THROTTLE_LIMIT ??= '100000';
process.env.THROTTLE_AUTH_LIMIT ??= '100000';
