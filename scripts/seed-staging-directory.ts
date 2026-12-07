import { pool, transaction } from '../server/db.js';

if (process.env.QUECARE_STAGING !== 'true' || !process.env.DATABASE_URL) {
  throw new Error('This script requires an isolated QueCare staging database.');
}

try {
  await transaction(async db => {
    await db.query(
      'INSERT INTO facilities (name, address, announcement) VALUES ($1, $2, $3) ON CONFLICT (name) DO NOTHING',
      ['QueCare Staging Health Unit', 'Meycauayan, Bulacan', 'Staging only. Use fictional information.'],
    );
    await db.query(
      `INSERT INTO information (id, kind, title, content, source, approved)
       VALUES ($1, 'faq', $2, $3, 'QueCare staging test content', true),
              ($4, 'faq', $5, $6, 'QueCare staging test content', true)
       ON CONFLICT (id) DO NOTHING`,
      [
        'fa6eb6ca-d72b-4a36-a760-276c620ed78e', 'How to book an appointment',
        'Sign in to your patient account, open Activities, choose an available timeslot, and confirm.',
        '1a3e5bd6-dc88-4ae0-a75f-24acdc326b9c', 'How to get a queue number',
        'Scan the Health Unit QR code and check in at the front desk to receive a queue number.',
      ],
    );
  });
} finally {
  await pool.end();
}
