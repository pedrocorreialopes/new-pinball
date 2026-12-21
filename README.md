# Pinball Brasil

Jogo de pinball (fliperama) completo feito só com HTML5, CSS3 e JavaScript puro —
sem bibliotecas, sem imagens e sem arquivos de áudio. A física é própria
(integração com passo fixo + colisões com cápsulas/círculos), o som é sintetizado
em tempo real com WebAudio e o recorde fica salvo no navegador.

## Como jogar

Abra `index.html` (ou o site publicado) e clique em **Jogar**.

| Ação | Teclado | Toque (celular) |
| --- | --- | --- |
| Flipper esquerdo | `←` ou `A` (ou Shift esq.) | tocar na metade esquerda da mesa, mantendo |
| Flipper direito | `→` ou `D` (ou Shift dir.) | tocar na metade direita da mesa, mantendo |
| Lançar a bola | segurar `Espaço` (ou `↑` / `W`) e soltar | segurar em qualquer ponto da mesa e soltar |
| Pausar / continuar | `P` ou `Esc` | botão ⏸ do HUD |
| Ligar/desligar som | `M` | botão 🔊 do HUD |

O lançamento é por carga: quanto mais tempo segurar, mais forte a bola sai pelo
canal (de 1480 a 1900 px/s, com a barra de carga desenhada no canal).

## Regras e pontuação

- **3 bolas** por partida; uma bola extra é concedida ao atingir 50 000 pontos.
- **Bumpers** (3, no centro): 100 × bônus por batida, com impulso forte.
- **Balanças** (2, nas laterais): 50 × bônus, arremessam a bola para o campo.
- **Alvos de queda** (4): 500 × bônus cada; derrubar os 4 dá bônus de 2 500 ×
  bônus e sobe o **multiplicador** de bônus em 1× (máximo 5×). Depois de ~1 s os
  alvos voltam a subir.
- **Rolamentos P-I-N** (3, acima dos alvos): 250 × bônus cada; completar as três
  letras dá "PIN!" (3 000 × bônus) e sobe o multiplicador em 1×. As letras
  apagam ~1 s depois.
- O **multiplicador** volta para 1× sempre que uma bola é perdida no dreno.
- **Dreno**: a bola cai no vão entre os flippers → perde uma bola. Depois da
  terceira, fim de jogo com a tela de resultado.
- **Recorde** (maior pontuação) é gravado em `localStorage` na chave
  `pinball-brasil.recorde`; é a única chave usada e nunca é limpa pelo jogo.
  O jogo avisa quando a partida supera o recorde anterior.

## Estrutura do projeto

```
index.html        marcos do gabinete: HUD, palco, canvas, overlay de menu, dica de retorno
css/style.css     tema neon, layout responsivo (desktop e celular), HUD, overlay
js/table.js       geometria da mesa (paredes, arco, bumpers, alvos, slings, flippers)
                  + drawStatic() que desenha o fundo (usado em cache offscreen)
js/audio.js       sons sintetizados: flipper, bumper, slingshot, alvo, jackpot,
                  lançamento, dreno, game over, bola extra (WebAudio, sem arquivos)
js/game.js        motor: estado, entrada, física, regras, partículas, HUD e render
```

Canvas lógico de **440 × 800** (campo de jogo em x 12..384, canal de lançamento
em x 384..428, centro do campo em x = 198). O canvas é escalado por
`devicePixelRatio` (limitado a 2,5) e o CSS limita o gabinete pela altura
disponível, mantendo a proporção sem cortes nem rolagem.

### Física (resumo)

- Passo fixo de 1/300 s, acumulado dentro do `delta` do `requestAnimationFrame`
  (máximo 0,05 s por quadro), gravidade 950 px/s², arrasto exponencial 0,22/s.
- Paredes, alvos, balanças e flippers são **cápsulas** (segmento + raio);
  bumpers e postes são **círculos**. A correção é posicional + impulso normal.
- Flippers giram a 13,5 rad/s ao subir e 11 rad/s ao descer; a velocidade do
  ponto de contato é transferida para a bola, e um atrito tangencial limitado
  (420 px/s²) permite "segurar" a bola na raquete.
- Sem comporta no canal: a velocidade mínima de lançamento já leva a bola até o
  teto do arco, que a redireciona ao campo.
- Anti-travamento: se a bola passa 3 s com velocidade < 28 px/s, recebe um
  pequeno empurrão aleatório; se voltar e parar no fundo do canal, o jogo
  recoloca a bola em posição de lançamento.

## Recursos implementados

- [x] Mesa completa: arco, paredes, inlanes, canal de lançamento com carga
- [x] 2 flippers com física de alavanca, 3 bumpers, 2 balanças, 4 alvos de queda,
      3 rolamentos (P-I-N), 2 postes
- [x] Placar, bolas restantes, multiplicador de bônus, bola extra, recorde
- [x] Efeitos: partículas, textos flutuantes, flashes, neon animado, luzes do arco
- [x] Som sintetizado com botão de mudo e pausa automática ao sair da aba
- [x] Controles de teclado e de toque na própria mesa
- [x] Layout responsivo (desktop e celular), cache do fundo em canvas offscreen
- [x] Tela inicial, pausa e fim de jogo com estatísticas

## Próximos passos sugeridos

- Tabela de recordes (Top 5) em tabela da plataforma, em vez de só o melhor
- Missões/objetivos por bola (ex.: "acerte os 3 bumpers em sequência")
- Ramps e orbits com sensores de passagem para bônus maiores
- Vibração no celular (`navigator.vibrate`) nas batidas fortes
- Modo "bola de fogo" temporário após completar P-I-N duas vezes

## Publicação

O site é estático e pode ser publicado com o Hosted Deploy da plataforma
(requer aprovação explícita do proprietário). Nenhum dado de visitante é
enviado a servidores: recorde e preferências ficam só no `localStorage`.
