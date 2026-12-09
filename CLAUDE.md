# Núcleo Contábil – instruções para o Claude

## Eventos da PHD (Pessoas › Comunicação › Programação - Eventos)

Os eventos ficam em `lib/pessoas/eventos.ts` (`EVENTOS_PHD`). Ao cadastrar um evento novo:

1. **Crie a pasta de fotos no SharePoint na mesma hora**, sem esperar pedido:
   - Site **Pessoas** › Documentos Compartilhados › **Eventos PHD**
     (driveId `b!xSnxnfMMH06lOvzQQHchHNq-CYo3Iy5BmIAVeeFTwYFcBLWdINPIQ4VCgZejbrBB`,
     pasta Eventos PHD itemId `01HZXUSYEQ7H6EVG6GU5BYRQ6MT3CRMCA3`).
   - Nome no padrão **`AAAA-MM-DD Nome do evento`** (data do evento), ex.:
     `2026-11-07 Circuito PHD`, `2026-12-11 Aniversário PHD 17 anos`, `2026-12-17 Confraternização`.
   - Use o conector Microsoft 365 (`sharepoint_create_folder`).
   - **Cor da pasta:** todas as pastas de eventos usam a mesma cor da `2026-11-07 Circuito PHD` (verde-água).
     O conector não define cor de pasta; ao criar, avise a T.I. para aplicar a cor
     (SharePoint › selecionar a pasta › ⋯ › Cor da pasta).
2. Aponte o campo `fotos` do evento para essa pasta: `` `${PASTA_FOTOS}/<nome da pasta com URL encode>` ``.
3. O evento entra sozinho no calendário do Pessoas na data dele (`eventosPHDParaCalendario`).
4. Mostre prévia antes de publicar e só suba para produção com aprovação.
