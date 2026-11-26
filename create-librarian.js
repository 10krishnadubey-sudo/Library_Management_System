require('dotenv').config();

const mysql = require('mysql2/promise');
const bcrypt = require('bcrypt');
const readline = require('readline');
const { dbConfig } = require('./backend/config/db');

const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
});

function ask(question) {
    return new Promise(resolve => rl.question(question, resolve));
}

async function createLibrarian() {
    let connection;

    try {
        const name = (await ask('Librarian name: ')).trim();
        const email = (await ask('Librarian email: ')).trim().toLowerCase();
        const password = await ask('Create librarian password (minimum 8 characters): ');

        if (!name || name.length > 100) {
            throw new Error('Enter a valid name of at most 100 characters.');
        }

        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 100) {
            throw new Error('Enter a valid email address.');
        }

        if (password.length < 8 || Buffer.byteLength(password, 'utf8') > 72) {
            throw new Error('Password must be at least 8 characters and no more than 72 bytes.');
        }

        connection = await mysql.createConnection(dbConfig);

        const [libraries] = await connection.execute(
            'SELECT Library_ID FROM Library WHERE Library_ID = 1'
        );

        if (libraries.length === 0) {
            throw new Error('Library_ID 1 was not found.');
        }

        const [existingMembers] = await connection.execute(
            'SELECT Member_ID FROM Member WHERE Email = ?',
            [email]
        );

        const [existingLibrarians] = await connection.execute(
            'SELECT Librarian_ID FROM Librarian WHERE Email = ?',
            [email]
        );

        if (existingMembers.length > 0 || existingLibrarians.length > 0) {
            throw new Error('This email already belongs to an account. Use a different email.');
        }

        const passwordHash = await bcrypt.hash(password, 12);

        await connection.execute(
            `INSERT INTO Librarian
                (Library_ID, Librarian_Name, Email, Password_Hash, Account_Status)
             VALUES (1, ?, ?, ?, 'ACTIVE')`,
            [name, email, passwordHash]
        );

        console.log('\nLibrarian account created successfully.');
        console.log('You can now use these credentials on the login page.');

    } catch (error) {
        console.error('\nCould not create librarian:', error.message);
    } finally {
        if (connection) {
            await connection.end();
        }

        rl.close();
    }
}

createLibrarian();
