Skribbl Clone - Run and Troubleshoot (Windows)

1) Requirements
- Node.js 18 LTS or 20 LTS (https://nodejs.org)
- npm 9 or 10: npm -v (update with: npm i -g npm@latest)

2) Start the Server (port 7000)
- PowerShell
  cd C:\Users\PrathviRaj\Downloads\game\server
  npm install
  npm start

3) Start the Client (port 7001)
- Option A (recommended on Windows, uses Vite):
  PowerShell
    cd C:\Users\PrathviRaj\Downloads\game\client
    npm install
    npm run dev
    - Opens http://localhost:7001 automatically
- Option B (Parcel):
  PowerShell
    cd C:\Users\PrathviRaj\Downloads\game\client
    npm install
    npm start
    - If you see snapshot errors, use: npm run start:clear

If 7001 is busy:
  npm run start:7002

4) Configure Backend URL
Client reads REACT_APP_BACKEND_URL from .env
- File: C:\Users\PrathviRaj\Downloads\game\client\.env
  REACT_APP_BACKEND_URL=http://localhost:7000

5) Common Issues
- npm install error: Cannot read properties of undefined (reading 'spec')
  Fix:
    npm i -g npm@latest
    Close PowerShell, open again
    In both client and server folders:
      rmdir /s /q node_modules
      del package-lock.json
      npm cache clean --force
      npm install

- Parcel not opening browser / not starting
  Run directly:
    npx parcel@2.9.3 serve src/index.html --port 7001 --open
  Clear cache if needed:
    rmdir /s /q .parcel-cache

- Client cannot connect to server
  Ensure server is running on 7000 and .env points to http://localhost:7000

6) Verify Green Player Box
- Open client with dev tools: http://localhost:7001/?dev=1
- Click: Dev: Mark me guessed (under Room)
- Your player tile should turn green.
- In a real game, when any player guesses correctly, their tile turns green automatically for the round.

7) Hints Logic
- Only 2 hints per word; 3 if the word has more than 12 letters.
- Hints appear later in the round (50%, 75% or 50%, 70%, 85%).

8) Ports
- Server: 7000
- Client: 7001 (or 7002 via npm run start:7002)

9) If you get "Unable to open snapshot file" on Windows
- Clear environment variables for this session (PowerShell):
  $env:NODE_OPTIONS=$null; $env:PARCEL_WORKERS="0"
- Or run the Windows-safe script:
  npm run start:clear
  (or npm run start:clear:7002 for port 7002)
- You can also double-click start_win_clear.bat inside the client folder.
