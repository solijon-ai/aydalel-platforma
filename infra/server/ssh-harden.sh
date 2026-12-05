#!/bin/bash
# SSH'ni kuchaytirish (IXTIYORIY, faqat egasi o'zi ishga tushiradi): parol bilan kirishni o'chiradi,
# faqat SSH kalit bilan kirish qoladi.
#   make server-ssh-harden
#
# Xavfsizlik: /root/.ssh/authorized_keys'da kamida bitta kalit bo'lmasa — hech narsa o'zgartirmaydi.
# Avval kalitni qo'shing va u bilan kira olishingizni tekshiring (docs/server-deploy.md, 1-bo'lim).
# Joriy SSH sessiya uzilmaydi. Qulflanib qolsangiz: Contabo panel → VNC konsol →
#   rm /etc/ssh/sshd_config.d/10-aydalel-hardening.conf && systemctl reload ssh
set -euo pipefail

[ "$(id -u)" -eq 0 ] || { echo "root sifatida ishga tushiring" >&2; exit 1; }

KEYS=/root/.ssh/authorized_keys
CONF=/etc/ssh/sshd_config.d/10-aydalel-hardening.conf

key_count="$(grep -Ec '^[^#]*(ssh-ed25519|ssh-rsa|ecdsa-sha2-[a-z0-9]+|sk-ssh-ed25519@openssh.com|sk-ecdsa-sha2-nistp256@openssh.com) AAAA' "$KEYS" 2>/dev/null || true)"
if [ "${key_count:-0}" -lt 1 ]; then
  cat >&2 <<EOF
TO'XTATILDI: $KEYS da SSH kalit yo'q — parolni o'chirsak serverga kira olmay qolasiz.

Avval o'z kompyuteringizda (Windows PowerShell yoki Linux/macOS terminal):
  ssh-keygen -t ed25519            # kalit yaratish (bir marta)
  type \$env:USERPROFILE\\.ssh\\id_ed25519.pub   # Windows: ochiq kalitni ko'rish
  cat ~/.ssh/id_ed25519.pub                    # Linux/macOS
Keyin serverda: ochiq kalit qatorini $KEYS fayliga qo'shing (chmod 600), yangi oynada
"ssh root@<server-IP>" parolsiz kirishini tekshiring va shundan keyin bu buyruqni qayta ishga tushiring.
EOF
  exit 1
fi

echo "authorized_keys'da $key_count ta kalit topildi."
echo "Diqqat: bundan keyin serverga faqat shu kalit(lar) bilan kirish mumkin bo'ladi (parol ishlamaydi)."
if [ "${YES:-}" != "1" ]; then
  read -r -p "Kalit bilan kira olishingizni tekshirdingizmi? Davom etish uchun 'ha' deb yozing: " answer
  [ "$answer" = "ha" ] || { echo "Bekor qilindi."; exit 1; }
fi

chmod 700 /root/.ssh
chmod 600 "$KEYS"

# sshd_config.d fayllari alifbo tartibida o'qiladi va birinchi qiymat ustun:
# "10-" Ubuntu/cloud-init'ning "50-cloud-init.conf" (PasswordAuthentication yes) faylidan oldin turadi.
cat > "$CONF" <<'EOF'
# Aydalel: faqat SSH kalit bilan kirish (infra/server/ssh-harden.sh). Bekor qilish: shu faylni o'chirib,
# systemctl reload ssh
PasswordAuthentication no
KbdInteractiveAuthentication no
PubkeyAuthentication yes
PermitRootLogin prohibit-password
PermitEmptyPasswords no
MaxAuthTries 4
LoginGraceTime 30
X11Forwarding no
EOF
chmod 644 "$CONF"

if ! sshd -t; then
  rm -f "$CONF"
  echo "sshd konfiguratsiyasi xato — o'zgarish bekor qilindi." >&2
  exit 1
fi

systemctl reload ssh 2>/dev/null || systemctl reload sshd 2>/dev/null || systemctl restart ssh
echo
sshd -T 2>/dev/null | grep -Ei '^(passwordauthentication|kbdinteractiveauthentication|permitrootlogin) ' || true
cat <<'EOF'

Tayyor. HOZIRGI OYNANI YOPMANG: yangi oynada "ssh root@<server-IP>" bilan kalit orqali kirishni
tekshiring. Kira olmasangiz, shu oynada bekor qiling:
  rm /etc/ssh/sshd_config.d/10-aydalel-hardening.conf && systemctl reload ssh
EOF
