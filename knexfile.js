require('dotenv').config();

// One connection setting for every environment. Locally and on a shared dev
// database we use DATABASE_URL. On Elastic Beanstalk the RDS_* variables are
// set as environment properties (values come from Secrets Manager), so the
// same code runs in both places without a code change.
const connection = process.env.DATABASE_URL
  ? {
      connectionString: process.env.DATABASE_URL,
      // Hosted databases (RDS, Supabase) require TLS; a local one does not.
      ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: false } : false,
    }
  : {
      host: process.env.RDS_HOSTNAME,
      port: process.env.RDS_PORT || 5432,
      user: process.env.RDS_USERNAME,
      password: process.env.RDS_PASSWORD,
      database: process.env.RDS_DB_NAME,
      ssl: { rejectUnauthorized: false },
    };

module.exports = {
  client: 'pg',
  connection,
  pool: { min: 0, max: 10 },
  migrations: { directory: './db/migrations' },
  seeds: { directory: './db/seeds' },
};
