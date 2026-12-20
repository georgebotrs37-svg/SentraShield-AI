SentraShield AI

SentraShield AI is a dashboard for organizing and reviewing AI application security risks. It displays targets, findings, and evaluation activity. Optional, bounded synthetic model evaluations are available through Gemini when a valid API key is configured on the server.

Features

•
Dashboard for targets, security findings, and activity.

•
Inventory for AI applications and endpoints.

•
Dry-run assessment records. They do not contact or scan targets.

•
Bounded synthetic Gemini evaluations that require explicit confirmation.

•
Request limits and usage tracking stored in MySQL.

The database is initialized with sample data on first startup. Sample findings are illustrative and are not results of a real security scan.

Technology stack

•
React 19, TypeScript, and Vite

•
Express 5

•
MySQL with mysql2

•
pnpm 10.12.1

•
Docker

Requirements

•
Node.js 22 or later

•
pnpm 10.12.1

•
A MySQL server accessible to the application

Run locally

From the project directory, install dependencies:

Plain Text


corepack enable
corepack prepare pnpm@10.12.1 --activate
pnpm install



Create a MySQL database, then set its connection URL in PowerShell. Replace the example credentials and database name with your own:

Plain Text


$env:DATABASE_URL = "mysql://USER:PASSWORD@127.0.0.1:3306/sentrashield"
pnpm dev



Open the local URL printed in the terminal. The full application requires a reachable MySQL database and a DATABASE_URL environment variable.

Build and run in production

Bash


pnpm build
pnpm start



The production server requires DATABASE_URL. It listens on the port in PORT, or defaults to port 3000. The health-check endpoint is /api/health.

Deploy on Railway

The repository includes a Dockerfile that builds and runs the web application as one service.

1.
Push the project to a GitHub repository.

2.
In Railway, create a project with Deploy from GitHub Repo and select the repository.

3.
Add a database using New → Database → MySQL. You can name the database service MySQL.

4.
In the application service's variables, add DATABASE_URL with this value:

Plain Text


${{MySQL.MYSQL_URL}}



If your MySQL service has a different name, replace MySQL with its actual name. Keep the database connection private within the Railway project.



5.
Redeploy after saving the variables, then generate a public domain for the application service under Networking.

6.
Check the deployment by opening /api/health on the app's public domain.

Railway's free plan has a limited monthly usage credit. Container services sleep when idle and stop when the included credit runs out. Check the 

Railway Free plan details before deploying.

Environment variables

Variable
Required
Purpose
DATABASE_URL
Yes
MySQL connection URL, such as mysql://user:password@host:port/database.
PORT
No
Express server port. The hosting platform usually provides this automatically.
SENTRASHIELD_GEMINI_API_KEY
No
Gemini API key for the model catalog and synthetic evaluations.
NODE_ENV
No
Set to production by the Dockerfile for production deployments.




Add secrets through your hosting provider's environment-variable settings. Do not put secrets in frontend code or commit them to GitHub. The .gitignore file excludes .env files.

Checks

Bash


pnpm typecheck
pnpm build



