# PrintPrep Studio Desktop (WhatsApp Web Split App)

Runs real **WhatsApp Web** on the left side and **PrintPrep Studio** on the right side inside ONE Windows desktop window.

When you click **Download** on any photo, PDF, or Excel file in the left WhatsApp Web pane, it is saved in `Downloads/PrintPrep-WhatsApp` and **automatically pushed into PrintPrep Studio on the right** — no folder picker, no `Ctrl+V` needed.

## Quick Test on Windows (2 Minutes)

1. Make sure **Node.js (v18+)** is installed on your Windows PC.
2. Open this `desktop` folder in Command Prompt / PowerShell.
3. Run:
   ```bash
   npm install
   npm start
   ```
4. A single desktop window opens:
   - **Left:** Scan your shop WhatsApp Web QR code once (stays logged in).
   - **Right:** Sign in to PrintPrep Studio.
   - Click **Download** on any customer photo / PDF / Excel in WhatsApp → it chimes and loads straight into the right workspace!

## Shortcuts & Menu

- **`Ctrl + Shift + W`** (or the **Hide / Show WhatsApp** button in the PrintPrep toolbar): Toggle the WhatsApp Web pane anytime.
- **View → WhatsApp Split Width**: Switch between `30%`, `38%`, or `50%`.
- **View → Open Downloads Folder**: View saved customer files (`Downloads/PrintPrep-WhatsApp`).

## Build a Standalone `.exe` Installer

```bash
npm run build:win
```

This creates both an installer (`NSIS`) and a portable `.exe` inside `desktop/dist/`.

## Optional: Use a Custom Deployed URL

By default it opens your PrintPrep Shared URL. To point it to another URL:

```powershell
$env:PRINTPREP_URL="https://your-domain.com/?studio=1"
npm start
```
