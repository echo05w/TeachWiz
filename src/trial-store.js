import { randomUUID } from 'node:crypto';

function fail(status, message) { throw Object.assign(new Error(message), { status }); }

// Trial lesson requests. A student keeps at most one waiting request per listing, and only the
// listing's owner can answer it. Students see the provider's name; owners also see the student's email.
export function trialStore(db) {
  const transaction = (action) => {
    db.exec('BEGIN IMMEDIATE');
    try { const result = action(); db.exec('COMMIT'); return result; }
    catch (error) { db.exec('ROLLBACK'); throw error; }
  };
  const columns = `t.id, t.listing_id AS listingId, l.title AS listingTitle, a.provider_name AS providerName,
    t.preferred_time AS preferredTime, t.message, t.status, t.response_note AS responseNote,
    t.created_at AS createdAt, t.decided_at AS decidedAt`;
  const from = `FROM trial_requests t JOIN listings l ON l.id = t.listing_id
    LEFT JOIN representative_applications a ON a.user_id = l.user_id AND a.status = 'approved'`;
  const withStudent = `${from} JOIN users s ON s.id = t.student_id`;
  // The same rule as the public catalog: an approved listing whose owner is a verified representative.
  const published = (listingId) => db.prepare(`SELECT 1 FROM listings l JOIN users u ON u.id = l.user_id
    JOIN representative_applications a ON a.user_id = u.id AND a.status = 'approved'
    WHERE l.id = ? AND l.status = 'approved' AND u.role = 'representative'`).get(listingId);

  return {
    requestTrial(studentId, input, now) {
      return transaction(() => {
        if (!published(input.listingId)) fail(404, 'This listing is unavailable.');
        if (db.prepare("SELECT 1 FROM trial_requests WHERE listing_id = ? AND student_id = ? AND status = 'pending'")
          .get(input.listingId, studentId)) fail(409, 'You already have a trial request waiting for this listing.');
        const id = randomUUID();
        db.prepare(`INSERT INTO trial_requests (id, listing_id, student_id, preferred_time, message, status, created_at)
          VALUES (?, ?, ?, ?, ?, 'pending', ?)`).run(id, input.listingId, studentId, input.preferredTime, input.message, now);
        return db.prepare(`SELECT ${columns} ${from} WHERE t.id = ?`).get(id);
      });
    },
    trialsFor(studentId) {
      return db.prepare(`SELECT ${columns} ${from} WHERE t.student_id = ?
        ORDER BY t.created_at DESC, t.rowid DESC LIMIT 100`).all(studentId);
    },
    incomingTrials(ownerId) {
      return db.prepare(`SELECT ${columns}, s.email AS studentEmail ${withStudent} WHERE l.user_id = ?
        ORDER BY t.status = 'pending' DESC, t.created_at DESC, t.rowid DESC LIMIT 100`).all(ownerId);
    },
    respondTrial(ownerId, input, now) {
      return transaction(() => {
        const row = db.prepare(`SELECT t.status, l.user_id AS ownerId FROM trial_requests t
          JOIN listings l ON l.id = t.listing_id WHERE t.id = ?`).get(input.id);
        // Other people's requests look the same as missing ones, so ids cannot be probed.
        if (!row || row.ownerId !== ownerId) fail(404, 'Trial request not found.');
        if (row.status !== 'pending') fail(409, 'This trial request has already been answered.');
        db.prepare("UPDATE trial_requests SET status = ?, response_note = ?, decided_at = ? WHERE id = ? AND status = 'pending'")
          .run(input.decision, input.note, now, input.id);
        return db.prepare(`SELECT ${columns}, s.email AS studentEmail ${withStudent} WHERE t.id = ?`).get(input.id);
      });
    },
  };
}
