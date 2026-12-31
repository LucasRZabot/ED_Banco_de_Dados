# Modelos de monstros (opcional)

Médio e Alto procuram um GLB animado para cada tipo de monstro. Auto e Baixo ignoram esta pasta e usam sempre os modelos procedurais.

Coloque o arquivo com o nome do tipo, em minúsculas:

| Arquivo | Monstro |
|---|---|
| `slime.glb` | Slime |
| `reiSlime.glb` | Rei Slime |
| `lobo.glb` | Lobo |
| `golem.glb` | Golem |
| `dragao.glb` | Dragão |
| `dragaoNevado.glb` | Dragão nevado |
| `dragaoRubro.glb` | Dragão rubro |
| `goblin.glb` | Goblin |
| `bandido.glb` | Bandido |
| `esqueleto.glb` | Esqueleto |
| `cavaleiro.glb` | Cavaleiro |

O nome do clipe de animação é reconhecido por trecho, sem diferenciar maiúsculas:

- parado: `idle`, `stand`, `breath`
- andando: `walk`, `run`, `move`
- ataque: `attack`, `slash`, `punch`, `hit`, `bite`, `swing`, `cast`
- morte: `die`, `death`, `dead`, `defeat`

Se o arquivo não existir, o jogo continua com o modelo procedural. Não é preciso reiniciar o servidor de desenvolvimento: o próximo spawn tenta de novo só se o arquivo ainda não tiver sido pedido nesta sessão. Recarregue a página depois de copiar um GLB novo.

## Licença

Este repositório é público. Não commite aqui modelos cuja licença proíba redistribuir os arquivos. A base OpenGame (personagens com animações Mixamo) é um desses casos: a licença impede republicar os GLB/FBX, então nenhum arquivo dela entra no git. Os `*.glb` desta pasta estão no `.gitignore` justamente para um teste local não vazar para o repositório.

Modelos CC0 (por exemplo Poly Haven ou real-3d-models) podem ser commitados se você quiser distribuí-los com o jogo. Nesse caso tire a regra correspondente do `.gitignore`.
