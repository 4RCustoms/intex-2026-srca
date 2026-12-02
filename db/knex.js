// Single shared connection pool. Every route imports this file so the app
// never opens more than one pool against the database.
// In production this pool connects to Amazon RDS with the RDS_* settings that
// Beanstalk provides (see knexfile.js). Each EC2 instance has its own pool of up
// to 10 connections; all instances share the same database.
module.exports = require('knex')(require('../knexfile'));
