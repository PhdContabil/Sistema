#!/bin/bash
# Ignored Build Step da Vercel: exit 0 = NÃO faz o build; exit 1 = faz o build.
# Quando o crédito do mês está no fim (≤7%), o cron /api/tecnologia/cron/vercel-uso liga DEPLOYS_PAUSADOS=sim
# e os deploys param até o ciclo de cobrança virar (dia 22). Emergência: commit com "[forcar-deploy]" na mensagem passa mesmo assim.
if [ "$DEPLOYS_PAUSADOS" = "sim" ]; then
  if git log -1 --pretty=%B 2>/dev/null | grep -q "\[forcar-deploy\]"; then
    echo "Deploys pausados por limite de crédito, mas o commit pediu [forcar-deploy]: seguindo com o build."
    exit 1
  fi
  echo "Deploys pausados: crédito da Vercel do mês quase no fim (DEPLOYS_PAUSADOS=sim). Volta quando o ciclo de cobrança virar (dia 22)."
  exit 0
fi
exit 1
