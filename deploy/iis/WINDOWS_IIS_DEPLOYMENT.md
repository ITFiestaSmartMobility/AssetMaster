# AssetCore ITAM — Windows 11 IIS + SQL Server Express Deployment Guide

This guide walks through building **AssetCore ITAM**, configuring a local **SQL Server Express** instance, running the Node.js backend as an auto-starting **Windows Service (NSSM)** on `127.0.0.1:3000`, and exposing it over **IIS 10 with HTTPS SSL** for public internet access.

---

## Architecture Overview

```
Public Internet (https://itam.yourdomain.com)
       │
       ▼  Router Port Forward (80 & 443 -> Windows 11 LAN IP)
Windows 11 Firewall + IIS 10 (Port 443 SSL / Port 80 -> HTTPS Redirect)
       │  URL Rewrite 2.1 + ARR 3.0 Reverse Proxy
       ▼  Loopback HTTP (127.0.0.1:3000)
Windows Service: AssetCoreITAM (NSSM running node dist-server\server.mjs)
       │  Parameterized T-SQL over TCP/IP (127.0.0.1:1433)
       ▼
Local SQL Server Express (Database: AssetCoreITAM, auto-initialized tables)
```

---

## 1. Prerequisites on Windows 11

Install the following components on the Windows 11 host:

1. **Node.js 22 LTS** (or 20 LTS)
   - Download the Windows `.msi` installer from https://nodejs.org/ and verify in PowerShell:
     ```powershell
     node -v
     npm -v
     ```
2. **IIS 10 + Required IIS Modules**
   - Open **PowerShell as Administrator** and enable IIS:
     ```powershell
     Enable-WindowsOptionalFeature -Online -FeatureName IIS-WebServerRole, IIS-WebServer, IIS-CommonHttpFeatures, IIS-HttpErrors, IIS-HttpRedirect, IIS-ApplicationDevelopment, IIS-Security, IIS-RequestFiltering, IIS-HttpCompressionStatic, IIS-ManagementConsole -All
     ```
   - Download and install **URL Rewrite 2.1**: https://www.iis.net/downloads/microsoft/url-rewrite
   - Download and install **Application Request Routing (ARR 3.0)**: https://www.iis.net/downloads/microsoft/application-request-routing
   - *(Tip: Restart IIS via `iisreset` in Administrator PowerShell after installing both modules.)*
3. **NSSM (Non-Sucking Service Manager)**
   - Download from https://nssm.cc/download, extract `win64\nssm.exe` to `C:\nssm\win64\nssm.exe` (or add it to system `PATH`).
4. **SQL Server Express** (e.g., SQL Server 2022 Express) + **SSMS** (SQL Server Management Studio)
   - Choose **Mixed Mode (SQL Server authentication and Windows authentication)** during setup, or enable Mixed Mode afterward in SSMS (**Server Properties → Security**).

---

## 2. Configure Local SQL Server Express

1. **Enable TCP/IP on Port `1433`**:
   - Open **SQL Server Configuration Manager**.
   - Expand **SQL Server Network Configuration → Protocols for SQLEXPRESS**.
   - Right-click **TCP/IP** → **Enable**.
   - Double-click **TCP/IP** → **IP Addresses** tab → scroll to **IPAll**:
     - Clear **TCP Dynamic Ports** (leave blank).
     - Set **TCP Port** to `1433`.
   - Restart the **SQL Server (SQLEXPRESS)** service from `services.msc`.
2. **Create the Database & Dedicated Least-Privilege SQL Login**:
   - Open SSMS (or `sqlcmd`), connect to `localhost\SQLEXPRESS`, and run:
     ```sql
     CREATE DATABASE AssetCoreITAM;
     GO

     CREATE LOGIN assetcore_app WITH PASSWORD = 'REPLACE_WITH_STRONG_SQL_PASSWORD', CHECK_POLICY = ON;
     GO

     USE AssetCoreITAM;
     GO
     CREATE USER assetcore_app FOR LOGIN assetcore_app;
     ALTER ROLE db_owner ADD MEMBER assetcore_app;
     GO
     ```
   - *(Note: `db_owner` allows AssetCore ITAM to auto-create its tables, CHECK constraints, and indexes on initial startup. Once tables are initialized, you can optionally downgrade to `db_datareader` + `db_datawriter`.)*

---

## 3. Place & Build the Application

Copy the project folder to a permanent location such as `C:\inetpub\assetcore-itam` (avoid user Desktop/Downloads folders so service permissions stay clean).

1. **Run the Windows Production Build Script** in PowerShell:
   ```powershell
   cd C:\inetpub\assetcore-itam
   Set-ExecutionPolicy -Scope Process Bypass
   .\deploy\iis\build-windows.ps1
   ```
   This installs dependencies, builds the React client into `dist\`, bundles the Express server into `dist-server\server.mjs`, creates `logs\`, and generates `.env` from `.env.example` if not present.

2. **Configure Production `.env`** (`C:\inetpub\assetcore-itam\.env`):
   ```env
   # Bind Node strictly to loopback so external traffic must go through IIS HTTPS
   HOST="127.0.0.1"
   PORT="3000"
   APP_URL="https://itam.yourdomain.com"

   # Local SQL Server Express over TCP port 1433
   DB_SERVER="127.0.0.1"
   DB_PORT="1433"
   DB_USER="assetcore_app"
   DB_PASSWORD="REPLACE_WITH_STRONG_SQL_PASSWORD"
   DB_NAME="AssetCoreITAM"
   DB_ENCRYPT="true"
   DB_TRUST_CERT="true"

   # Generate a strong random secret in PowerShell:
   # [Convert]::ToBase64String((1..48 | ForEach-Object { Get-Random -Maximum 256 }))
   JWT_SECRET="REPLACE_WITH_LONG_RANDOM_SECRET"

   # Optional: leave blank to use the first-run Super Admin setup form over HTTPS
   SUPER_ADMIN_EMAIL=""
   SUPER_ADMIN_PASSWORD=""
   ```
   - **Important**: Restrict NTFS permissions on `.env` so only `Administrators` and `SYSTEM` can read it.

---

## 4. Register & Start the Backend Windows Service

Open **PowerShell as Administrator**:

```powershell
cd C:\inetpub\assetcore-itam
Set-ExecutionPolicy -Scope Process Bypass
.\deploy\iis\install-service.ps1
```

Expected output:
- Service `AssetCoreITAM` status: `Running`
- Health check response: `{"status":"ok","app":"AssetCore ITAM","persistence":"mssql"}`

If `persistence` shows `"preview-json"` instead of `"mssql"`, check `logs\service-stderr.log` for SQL Server Express login or TCP port `1433` details.

---

## 5. Configure IIS Reverse Proxy & Public HTTPS SSL

### A. Enable ARR Proxy & Unlock Forwarded Headers (One-Time Server Setup)
1. Open **IIS Manager** (`inetmgr`).
2. Click the **root server node** (your PC name in the left Connections pane).
3. Double-click **Application Request Routing Cache** → **Server Proxy Settings** (right Actions pane):
   - Check **Enable proxy** → click **Apply**.
4. Click the **root server node** again → double-click **URL Rewrite**:
   - In the right Actions pane, click **View Server Variables...** → **Add...** and add both:
     - `HTTP_X_FORWARDED_PROTO`
     - `HTTP_X_FORWARDED_HOST`
   *(Required so `deploy\iis\web.config` can pass HTTPS protocol and host headers cleanly without an HTTP 500.50 error.)*

### B. Create the IIS Site & Mount `deploy\iis`
1. Create a small dedicated folder for the IIS site root, e.g. `C:\inetpub\assetcore-iis-proxy`, and copy `C:\inetpub\assetcore-itam\deploy\iis\web.config` into `C:\inetpub\assetcore-iis-proxy\web.config`.
   - *(Keeping the IIS root separate from `C:\inetpub\assetcore-itam` prevents IIS/anonymous users from ever reading `.env`, `server/`, or `logs/`.)*
2. In **IIS Manager**, right-click **Sites → Add Website...**:
   - **Site name**: `AssetCoreITAM`
   - **Physical path**: `C:\inetpub\assetcore-iis-proxy`
   - **Binding (initial HTTP)**: Type `http`, Port `80`, Host name `itam.yourdomain.com`
3. Set the Site's **Application Pool** → **Basic Settings** → **.NET CLR version**: `No Managed Code`.

### C. DNS, Router Port Forwarding & Windows Firewall
1. **Public DNS**: Point an `A` record for `itam.yourdomain.com` to your public IP address.
2. **Router Port Forwarding**: Forward external TCP ports `80` (for HTTP redirect + Let's Encrypt validation) and `443` (HTTPS) to your Windows 11 PC's static LAN IP. *(Never expose port `3000` or `1433` to the router or internet.)*
3. **Windows Defender Firewall** (Administrator PowerShell):
   ```powershell
   New-NetFirewallRule -DisplayName "IIS HTTP Inbound" -Direction Inbound -Protocol TCP -LocalPort 80 -Action Allow
   New-NetFirewallRule -DisplayName "IIS HTTPS Inbound" -Direction Inbound -Protocol TCP -LocalPort 443 -Action Allow
   ```

### D. Bind Public HTTPS SSL Certificate
- **Option 1 — Free Automated Let's Encrypt (`win-acme`)**:
  1. Download `win-acme` from https://www.win-acme.com/ and run `wacs.exe` as Administrator.
  2. Choose **N** (Create certificate with default settings) → select the `AssetCoreITAM` IIS site → accept bindings for `itam.yourdomain.com`.
  3. `win-acme` automatically binds port `443` with SNI in IIS and schedules auto-renewal (the `Allow ACME Challenge` rule in `web.config` ensures renewals pass without redirect conflicts).
- **Option 2 — Commercial / Organization PFX Certificate**:
  1. In IIS Manager → root server node → **Server Certificates** → **Import...** your `.pfx` file.
  2. On the `AssetCoreITAM` site → **Bindings...** → **Add...** → Type `https`, Port `443`, Host name `itam.yourdomain.com`, check **Require Server Name Indication**, select your certificate.

---

## 6. Final Verification & Initial Super Admin Setup

1. Verify API health over public HTTPS:
   ```powershell
   Invoke-RestMethod -Uri 'https://itam.yourdomain.com/api/health'
   ```
   Confirm `"status": "ok"` and `"persistence": "mssql"`.
2. Open `https://itam.yourdomain.com` in a browser.
3. On the **Initial Super Admin Setup** screen, create your Platform Super Admin account (immediately locks one-time bootstrap setup).
4. You will land on **Company & Tenant Management**—create your first organization, provision a Company Admin, and verify table creation in SSMS (`AssetCoreITAM` database).

---

## Troubleshooting

| Symptom | Likely Cause | Fix |
| :--- | :--- | :--- |
| **HTTP 500.50 / 500.52** | `HTTP_X_FORWARDED_PROTO` / `HTTP_X_FORWARDED_HOST` not whitelisted | Add both in IIS Manager → Root Node → URL Rewrite → **View Server Variables** |
| **HTTP 502.3 Bad Gateway** | ARR Proxy disabled or `AssetCoreITAM` Windows Service stopped | Enable Proxy in ARR Server Proxy Settings; check `Get-Service AssetCoreITAM` & `logs\service-stderr.log` |
| **`persistence: "preview-json"`** | SQL Server Express TCP/IP disabled or login error | Enable TCP/IP port `1433` in SQL Server Configuration Manager, restart `SQLEXPRESS`, set `DB_TRUST_CERT="true"` in `.env`, restart `AssetCoreITAM` service |
| **HTTP requests not redirecting to HTTPS** | Port 80 binding missing on IIS site | Add `http` port `80` binding with your hostname so URL Rewrite can issue the 301 HTTPS redirect |
