# e-Barangay authentication API

This repository did not include a backend or database. This small Node.js API supplies the login, session, and logout endpoints and creates a local SQLite database on first start. It requires Node.js 24. The database is created at `backend/data/auth.sqlite` by default.

The app currently uses **frontend-only demo login** (`src/services/demoAuthentication.js`). It does not call this API. Enter any non-empty email and password, then choose Resident or Administrator.

Start Expo from the project root:

```sh
npm start
# or: npm run android
```

To run the preserved backend separately for authentication development, use `node backend/server.cjs`.

For the Android emulator, the app uses `http://10.0.2.2:3000` by default. iOS simulator and web use `http://localhost:3000`. Set `EXPO_PUBLIC_AUTH_API_URL` to the API's reachable URL for a physical device or hosted backend. The API binds to `0.0.0.0`; set `AUTH_ALLOWED_ORIGIN` to the exact web origin when hosting the web app.

The first start seeds these demo accounts if their email addresses are not already in the database:

- Resident: `resident@gmail.com` / `resident123`
- Administrator: `admin@gmail.com` / `admin123`

Passwords are stored as salted scrypt hashes. Session tokens are random, expire after 12 hours, and only their SHA-256 hashes are stored in SQLite. The mobile client holds the token in memory and revokes it on logout; restarting the app requires a new sign-in.

This API is for local development and demo accounts. Deploy behind HTTPS, replace the demo credentials, and use a production database and operational security controls before handling real resident accounts or data.
