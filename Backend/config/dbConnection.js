import pgPool from '../config/db.js';

export const query = (text, params) => pgPool.query(text, params);

export const connect = () => pgPool.connect();