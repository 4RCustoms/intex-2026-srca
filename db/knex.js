// Single shared connection pool. Every route imports this file so the app
// never opens more than one pool against the database.
module.exports = require('knex')(require('../knexfile'));
