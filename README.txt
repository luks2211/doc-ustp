DocUSTP update (made for the main branch)
Includes: refund requests, admin Confirm Claimed / Confirm Refunded,
admin-approved reschedule, and the deadline demo page.

1. Copy everything in this zip into your DocUSTP folder and choose "Replace" when asked.
   (Your folder is the one that contains package.json.)
2. Run registrar-vercel/migrations/002_refund_requests.sql once in DBeaver on your Railway database.
3. In PowerShell:  npm.cmd install   then   npm.cmd test   then   npm.cmd run build
4. git add api src tests public registrar-vercel
   git commit -m "Add refunds, claim confirmation, reschedule approval, deadline demo"
   git push
Demo page after deploy: /deadline-demo.html
