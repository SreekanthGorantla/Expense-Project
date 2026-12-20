const requiredVariables = ['DB_HOST', 'DB_USER', 'DB_PWD', 'DB_DATABASE'];
const missingVariables = requiredVariables.filter((name) => !process.env[name]);

if (missingVariables.length > 0) {
    throw new Error(`Missing required database environment variables: ${missingVariables.join(', ')}`);
}

module.exports = Object.freeze({
    DB_HOST: process.env.DB_HOST,
    DB_USER: process.env.DB_USER,
    DB_PWD: process.env.DB_PWD,
    DB_DATABASE: process.env.DB_DATABASE,
    DB_SSL: process.env.DB_SSL !== 'false'
});
