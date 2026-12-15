import session from 'express-session';
import MySQLStoreFactory from 'express-mysql-session';
import { pool } from '../db/pool.js';

const MySQLStore = MySQLStoreFactory(session);

export const sessionStore = new MySQLStore(
    {
        clearExpired: true,
        checkExpirationInterval: 15 * 60 * 1000,
        expiration: 24 * 60 * 60 * 1000,
        createDatabaseTable: true,
        endConnectionOnClose: false,
    },
    pool,
);

export const sessionMiddleware = session({
    name: 'find_my_laundry.sid',
    secret: process.env.SESSION_SECRET,
    store: sessionStore,
    resave: false,
    saveUninitialized: false,
    cookie: {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
        maxAge: 24 * 60 * 60 * 1000,
    },
});
