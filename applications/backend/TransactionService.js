const dbcreds = require('./DbConfig');
const mysql = require('mysql2'); // Change to mysql2

const con = mysql.createConnection({
    host: process.env.DB_HOST || dbcreds.DB_HOST,
    user: process.env.DB_USER || dbcreds.DB_USER,
    password: process.env.DB_PWD || dbcreds.DB_PWD,
    database: process.env.DB_DATABASE || dbcreds.DB_DATABASE,
    ssl: dbcreds.DB_SSL ? { rejectUnauthorized: true } : undefined
});

function addTransaction(amount,desc){
    const sql = 'INSERT INTO `transactions` (`amount`, `description`) VALUES (?, ?)';
    con.query(sql, [amount, desc], function(err,result){
        if (err) throw err;
        //console.log("Adding to the table should have worked");
    })
    return 200;
}

function getAllTransactions(callback){
    var mysql = "SELECT * FROM transactions";
    con.query(mysql, function(err,result){
        if (err) throw err;
        //console.log("Getting all transactions...");
        return(callback(result));
    });
}

function findTransactionById(id,callback){
    const sql = 'SELECT * FROM transactions WHERE id = ?';
    con.query(sql, [id], function(err,result){
        if (err) throw err;
        console.log(`retrieving transactions with id ${id}`);
        return(callback(result));
    })
}

function deleteAllTransactions(callback){
    var mysql = "DELETE FROM transactions";
    con.query(mysql, function(err,result){
        if (err) throw err;
        //console.log("Deleting all transactions...");
        return(callback(result));
    })
}

function deleteTransactionById(id, callback){
    const sql = 'DELETE FROM transactions WHERE id = ?';
    con.query(sql, [id], function(err,result){
        if (err) throw err;
        console.log(`Deleting transactions with id ${id}`);
        return(callback(result));
    })
}

module.exports = {
    addTransaction,
    getAllTransactions,
    findTransactionById,
    deleteAllTransactions,
    deleteTransactionById
};
