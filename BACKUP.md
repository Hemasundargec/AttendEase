# Backup and recovery

Student attendance is the important data. Back it up before you rely on the app.

## 1. Backups
- **MongoDB Atlas free (M0) has no automatic backups.** Either use a paid cluster (M10+ includes continuous backup and point-in-time restore) or run the script below.
- Install the MongoDB Database Tools (https://www.mongodb.com/try/download/database-tools), then:
  ```
  cd server
  MONGODB_URI="mongodb+srv://USER:PASS@cluster/attendease" ./scripts/backup.sh ./backups
  ```
  (Windows: use Git Bash or WSL, or run `mongodump --uri="..." --archive=backup.gz --gzip` directly.)
- Schedule it daily (cron: `0 2 * * * cd /path/server && MONGODB_URI=... ./scripts/backup.sh /safe/place`).
- **Retention:** keep 14 daily backups (the script does this), plus one per month for a year. Copy them to a different place than the server (a drive or cloud storage you control).
- The `backups/` folder, `.env` and the connection string must never be committed to GitHub (`.gitignore` already excludes `.env`; do not add backup files to the repo).

## 2. Check a backup is usable (do this monthly)
1. `mongorestore --uri="mongodb+srv://.../attendease_verify" --archive=FILE --gzip --nsFrom="attendease.*" --nsTo="attendease_verify.*"` into a **throwaway** database name.
2. Compare counts with production: in Atlas open Collections and compare `users`, `attendanceentries` and `subjects` document counts.
3. Drop the verify database afterwards.
A backup you have never restored is not a backup.

## 3. Restoring after a loss
1. Stop the app (or pause reminders in Admin, Overview) so nothing writes while you restore.
2. Restore into the database name the app uses:
   `mongorestore --uri="$MONGODB_URI" --archive=FILE --gzip --drop`
   (`--drop` replaces existing collections; only use it when you really mean to replace the data.)
3. Start the app, open `/api/health` (should say `"db":"up"`) and log in as admin to check the Students count.
4. Data entered after the backup time is lost; ask students to re-enter those days.

## 4. Protection against accidental deletion
- The admin dashboard has no "delete student" or "delete attendance" action. Accounts can only be disabled or suspended, which keeps the data.
- Reminder logs expire automatically after 90 days; nothing else is auto-deleted.
- Use a separate database user for the app with only read/write on the `attendease` database (Atlas, Database Access) so a leaked app password cannot drop other databases.
- Tests that need MongoDB only run against `TEST_MONGODB_URI`; use a throwaway database such as `attendease_test`, never the real one.
