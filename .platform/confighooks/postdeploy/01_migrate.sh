#!/bin/bash
# Copy of .platform/hooks/postdeploy/01_migrate.sh. Beanstalk runs hooks/ on
# a code deploy and confighooks/ on a settings change (for example a new
# environment property); without this copy, a settings change skips migrations.
# Keep the two files identical.
#
# Brings the database up to date after each deploy by running the Knex
# migrations in db/migrations. Already-run migrations are skipped (Knex records
# them in knex_migrations) and Knex's own lock stops two instances running
# them at once. Seeds are NOT run here: they reset the sample data, so they
# are run once by hand after the first deploy.
set -euo pipefail
cd /var/app/current

# Platform hooks do not see Beanstalk environment properties, so load them.
# Each value is single-quoted so symbols in a password stay literal.
eval "$(/opt/elasticbeanstalk/bin/get-config environment | node -e '
  const env = JSON.parse(require("fs").readFileSync(0, "utf8"));
  for (const [key, value] of Object.entries(env)) {
    if (/^[A-Z_][A-Z0-9_]*$/.test(key)) console.log(`export ${key}='"'"'${String(value).replace(/'"'"'/g, `'"'"'\\'"'"''"'"'`)}'"'"'`);
  }
')"

npm run migrate
