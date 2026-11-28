# Radar BetPro (Betfair)

Programa independiente que vigila Betfair Exchange y manda dos tipos de aviso a Telegram:

- **⚽ LIVE GOLES**: "gol en la 1ª parte" o "gol en el partido" (un gol más) cuando la cuota de Betfair está entre 1.50 y 1.90 y la probabilidad calculada es del 75 % o más.
- **💱 ARBITRAJE**: mercados de Betfair donde apostando a favor (o en contra) de todos los resultados se gana pase lo que pase, descontada la comisión. Se marca siempre como "no es un aviso de goles".

Además:

- **Registro** (`data/registro.csv`): cada aviso con su cuota, probabilidad y resultado oficial de Betfair, que se liquida solo. Los casos con un 62–75 % se guardan como **SOMBRA** (sin aviso) para medir si el modelo acierta lo que dice.
- **Panel web** con tres pestañas: Live goles, Arbitraje y Registro.

No apuesta: solo avisa. Sin dependencias: solo Node 20 o superior.

## Cómo calcula la probabilidad

1. Antes del partido guarda los goles esperados que implica el precio Más/Menos 2.5 de Betfair. El backtest de `scripts/backtest-goles` (18.004 partidos) mostró que ese precio predice igual o mejor que el historial de 40 partidos por equipo.
2. En directo estima el minuto y los goles a partir de los mercados abiertos, y calcula la probabilidad de otro gol en lo que queda (45 % de los goles en la 1ª parte y 55 % en la 2ª, calibrado en el backtest).
3. Si el partido empezó sin que el radar viera su precio prepartido, no avisa.

Limitaciones: el minuto es aproximado (Betfair no da el reloj del partido). No usa tiros ni ataques: no hay datos gratis de eso para ligas menores. El modelo aún no está probado en directo; el registro SOMBRA sirve para eso.

## Instalación en un VPS (Ubuntu 24.04)

Guía paso a paso con enlaces: [GUIA.md](GUIA.md). Lo más fácil es `sudo bash instalar.sh`, que pide las claves una a una. Instalación manual:

```bash
# 1) Node y el código
sudo apt-get update && sudo apt-get install -y nodejs git
node --version   # debe ser 20 o superior; si no: sudo apt-get install -y ca-certificates curl && curl -fsSL https://deb.nodesource.com/setup_22.x | sudo bash - && sudo apt-get install -y nodejs
sudo useradd -r -m -s /usr/sbin/nologin betpro
sudo git clone https://github.com/alvarogavilan/betpro-ai /opt/betpro-ai   # te pedirá un token de GitHub (repo privado)
sudo chown -R betpro:betpro /opt/betpro-ai

# 2) Claves (se escriben en el servidor, nunca en el chat)
cd /opt/betpro-ai/radar-betfair
sudo -u betpro cp .env.example .env
sudo -u betpro nano .env

# 3) Comprobar y arrancar como servicio (se reinicia solo y arranca con el servidor)
sudo -u betpro npm test
sudo cp betpro-radar.service /etc/systemd/system/
sudo systemctl daemon-reload && sudo systemctl enable --now betpro-radar
journalctl -u betpro-radar -f     # ver lo que hace
```

Panel: `http://IP_DEL_SERVIDOR:8080/?t=TU_DASHBOARD_TOKEN`.

## Copia del registro en GitHub (opcional)

Pon `REGISTRO_GIT=1` y `DATA_DIR` apuntando a una carpeta que sea un clon de un repo privado tuyo (por ejemplo `betpro-registro`) con permiso de escritura. Cada 6 horas hace commit y push del registro.
