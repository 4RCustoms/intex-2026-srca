// Database connection settings for Knex, used by the app (db/knex.js), the
// session store (app.js) and the `npm run migrate` / `npm run seed` commands.
// Production: PostgreSQL on Amazon RDS, in the VPC's private subnets
// (infra/vpc.yaml); only the app servers' security group may connect, on 5432.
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
  // Migrations run automatically after every deploy (.platform/hooks/postdeploy/01_migrate.sh).
  migrations: { directory: './db/migrations' },
  seeds: { directory: './db/seeds' },
};
