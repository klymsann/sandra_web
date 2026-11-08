const { Client } = require("pg");
const bcrypt = require("bcryptjs");
const pool = require("./db");
const { loadModel } = require("./transcribe");

async function setup() {
  const client = new Client({
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    host: process.env.DB_HOST,
    port: process.env.DB_PORT,
    database: "postgres",
  });
  await client.connect();
  const exists = await client.query("SELECT 1 FROM pg_database WHERE datname = $1", [process.env.DB_NAME]);
  if (exists.rows.length === 0) {
    await client.query("CREATE DATABASE " + process.env.DB_NAME);
  }
  await client.end();

  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user',
      token TEXT
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS tasks (
      id SERIAL PRIMARY KEY,
      user_id INTEGER REFERENCES users(id),
      file_name TEXT,
      duration REAL,
      status TEXT DEFAULT 'queued',
      progress INTEGER DEFAULT 0,
      stage TEXT DEFAULT 'У черзі',
      log TEXT DEFAULT '',
      result TEXT,
      server INTEGER,
      created_at TIMESTAMP DEFAULT NOW(),
      started_at TIMESTAMP,
      finished_at TIMESTAMP
    )
  `);

  const admin = await pool.query("SELECT id FROM users WHERE username = 'admin'");
  if (admin.rows.length === 0) {
    const hash = await bcrypt.hash("admin123", 10);
    await pool.query("INSERT INTO users (username, password_hash, role) VALUES ('admin', $1, 'admin')", [hash]);
  }

  console.log("Database is ready. Admin: admin / admin123");
  await pool.end();

  console.log("Downloading Whisper model...");
  await loadModel();
  console.log("Model is ready");
}

setup();
