echo 'ssh to prod server'
ssh -tt htzr <<'ENDSSH'
sudo -s
cd /opt/dokima/dokima-backend
ls

echo "------------"
echo "NEXT deployment - Backend API"
echo "------------"

sleep 5
cd opt/dokima/dokima-backend
git reset --hard
git pull origin
npm install
if ! npm run build; then
  echo "shared: npm run build failed, stopping deployment."
  exit 1
fi

pm2 start ecosystem.config.js

pm2 logs dokima-api

ENDSSH