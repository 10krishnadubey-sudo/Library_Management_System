require('dotenv').config();
const mysql = require('mysql2/promise');

const dbHost = process.env.DB_HOST || process.env.MYSQLHOST || 'localhost';
const dbPort = Number(process.env.DB_PORT || process.env.MYSQLPORT || 3306);
const dbUser = process.env.DB_USER || process.env.MYSQLUSER || 'root';
const dbPassword = process.env.DB_PASSWORD !== undefined ? process.env.DB_PASSWORD : (process.env.MYSQLPASSWORD || '');
const dbName = process.env.DB_NAME || process.env.MYSQLDATABASE || 'library_management';

console.log('--- DB CONFIG CHECK ---');
console.log('Host:', dbHost);
console.log('Port:', dbPort);
console.log('Database:', dbName);
console.log('User configured?:', dbUser ? 'Yes' : 'No');
console.log('Password exists?:', dbPassword ? 'Yes' : 'No');
console.log('-----------------------');

const dbConfig = {
    host: dbHost,
    port: dbPort,
    user: dbUser,
    password: dbPassword,
    database: dbName,
    waitForConnections: true,
    connectionLimit: 10,
    dateStrings: true
};

if (process.env.DB_SSL === 'true' || process.env.MYSQL_SSL === 'true') {
    dbConfig.ssl = { rejectUnauthorized: false };
}

const pool = mysql.createPool(dbConfig);

function testDbConnection() {
    pool.getConnection()
        .then((connection) => {
            console.log(`✅ Database connection established successfully (database: "${dbName}" on ${dbHost}:${dbPort})`);
            connection.release();
        })
        .catch((error) => {
            console.error('❌ Database connection failed on startup:');
            console.error(`   Error code: ${error.code || 'UNKNOWN'}`);
            console.error(`   Error message: ${error.message}`);
            console.error('   Please check your database service and environment variables (DB_HOST/MYSQLHOST, DB_PORT/MYSQLPORT, DB_USER/MYSQLUSER, DB_PASSWORD/MYSQLPASSWORD, DB_NAME/MYSQLDATABASE).');
        });
}

module.exports = {
    pool,
    testDbConnection,
    dbConfig
};
