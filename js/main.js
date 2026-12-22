(() => {
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const hasGsap = typeof window.gsap !== "undefined";

  const nav = document.getElementById("nav");

  /** Evento na Himetrica. O script carrega com defer e pode faltar (bloqueador): nunca quebra a página. */
  const rastreia = (nome, dados = {}) => {
    try {
      window.himetrica?.track(nome, { pagina: location.pathname, ...dados });
    } catch (erro) {
      console.warn("Himetrica indisponível:", erro);
    }
  };

  /** Cor de fundo do tema atual (--papel), de 0 a 1, para os efeitos em WebGL. */
  const corDoFundo = () => getComputedStyle(document.documentElement).getPropertyValue("--papel").trim().split(/\s+/).map((v) => v / 255);

  const rolagem = initRolagem();
  initTema();
  initNavScroll();
  initTracking();
  initForm();
  initButtonLight();
  initHeroCards();
  initTestimonials();
  initVitrine();
  initLente();
  initCursor();
  initArte();
  initWhatsapp();
  initTitulos();
  document.querySelectorAll("[data-ano]").forEach((el) => { el.textContent = new Date().getFullYear(); }); // © do rodapé

  // Sem GSAP (CDN bloqueado) ou com movimento reduzido: mostra tudo parado.
  if (!hasGsap || reduced) return;

  gsap.registerPlugin(ScrollTrigger);
  initProjects();

  /* ---------- Rolagem suave (Lenis) ----------
     A roda do mouse desliza até parar e os links #seção vão rolando. No toque continua a rolagem do
     aparelho. Com movimento reduzido ou sem a biblioteca, fica a rolagem normal do navegador. */
  function initRolagem() {
    if (reduced || typeof window.Lenis === "undefined") return null;
    return new Lenis({
      autoRaf: true,
      lerp: 0.085, // menor = mais macio e mais demorado para parar
      anchors: true,
      prevent: (el) => el.tagName === "TEXTAREA", // o campo de mensagem rola por dentro
    });
  }

  /* ---------- Modo claro e escuro: o botão do menu troca e a escolha fica salva no navegador ---------- */
  function initTema() {
    const botao = document.getElementById("tema");
    const raiz = document.documentElement;
    let tema = raiz.dataset.tema === "claro" ? "claro" : "escuro";
    const mostra = () => {
      const claro = raiz.dataset.tema === "claro";
      botao.setAttribute("aria-label", claro ? "Ativar modo escuro" : "Ativar modo claro");
      document.querySelector('meta[name="theme-color"]')?.setAttribute("content", claro ? "#f4f4f4" : "#0c0c0c");
    };
    const troca = () => {
      if (tema === "claro") raiz.dataset.tema = "claro";
      else delete raiz.dataset.tema;
      mostra();
      document.dispatchEvent(new Event("tema")); // a arte e a lente redesenham com o fundo novo
    };
    botao.addEventListener("click", () => {
      tema = tema === "claro" ? "escuro" : "claro";
      // passagem suave entre os temas, nos navegadores que têm View Transitions
      if (document.startViewTransition && !reduced) document.startViewTransition(troca).ready.catch(() => {}); // clique rápido cancela a animação anterior
      else troca();
      try {
        localStorage.setItem("tema", tema);
      } catch {
        // navegador sem armazenamento: a troca vale só nesta página
      }
    });
    mostra();
  }

  /* ---------- Menu: encolhe e fixa ao rolar ---------- */
  function initNavScroll() {
    const update = () => nav.classList.toggle("is-scrolled", window.scrollY > 60);
    update();
    window.addEventListener("scroll", update, { passive: true });
  }

  /* ---------- Hero: clicar num card lateral traz ele para o centro ---------- */
  function initHeroCards() {
    const cards = [...document.querySelectorAll(".hero-card")];
    const order = ["left", "center", "right"];
    const label = (card, pos) => {
      const name = card.querySelector("b")?.textContent || card.querySelector(".hero-card__label")?.textContent || "projeto";
      if (pos === "center") card.removeAttribute("aria-label");
      else card.setAttribute("aria-label", `Ver ${name} no centro`);
    };
    cards.forEach((card) => {
      card.addEventListener("click", () => {
        const pos = card.dataset.pos;
        if (pos === "center") return;
        // gira as posições: o clicado vai pro centro e os outros andam junto
        const shift = pos === "left" ? 1 : -1;
        cards.forEach((c) => {
          const i = order.indexOf(c.dataset.pos);
          c.dataset.pos = order[(i + shift + 3) % 3];
          label(c, c.dataset.pos);
        });
      });
    });
  }

  /* ---------- Depoimentos: setas trocam o depoimento (só aparecem com 2 ou mais) ---------- */
  function initTestimonials() {
    const slides = [...document.querySelectorAll(".testimonial__slide")];
    const nav = document.getElementById("depoimentos-nav");
    if (slides.length < 2) return;
    const count = nav.querySelector(".testimonial__count");
    let current = 0;
    const show = (i) => {
      current = (i + slides.length) % slides.length;
      slides.forEach((s, k) => {
        s.classList.toggle("is-active", k === current);
        s.setAttribute("aria-hidden", String(k !== current));
      });
      count.textContent = `${current + 1} / ${slides.length}`;
    };
    nav.hidden = false;
    nav.querySelectorAll(".testimonial__arrow").forEach((btn) => {
      btn.addEventListener("click", () => show(current + Number(btn.dataset.dir)));
    });
    show(0);
  }

  /* ---------- Botões laranja: a luz do hover segue o cursor ---------- */
  function initButtonLight() {
    document.querySelectorAll(".btn").forEach((btn) => {
      btn.addEventListener("pointermove", (e) => {
        const r = btn.getBoundingClientRect();
        btn.style.setProperty("--mx", `${e.clientX - r.left}px`);
        btn.style.setProperty("--my", `${e.clientY - r.top}px`);
      });
    });
  }

  /* ---------- Vitrine da home: imagens no centro, listas sincronizadas nas laterais ----------
     Só no computador. Os textos saem de cada item e vão para o painel da direita; abaixo de
     1024px voltam para baixo da imagem. O projeto ativo é o mais perto do meio da tela. */
  function initVitrine() {
    const vitrine = document.getElementById("vitrine");
    if (!vitrine) return;
    const itens = [...vitrine.querySelectorAll(".vitrine__item")];
    const textos = itens.map((item) => item.querySelector(".vitrine__copy"));
    const cria = (tag, classe, pai) => {
      const el = document.createElement(tag);
      el.className = classe;
      pai?.append(el);
      return el;
    };

    const nomes = cria("div", "vitrine__painel vitrine__painel--nomes");
    const tipos = cria("div", "vitrine__painel vitrine__painel--tipos");
    const listaNomes = cria("ul", "vitrine__lista", nomes);
    const conta = cria("p", "vitrine__conta", nomes);
    const listaTipos = cria("ul", "vitrine__lista", tipos);
    const caixa = cria("div", "vitrine__textos", tipos);
    const ficha = cria("div", "vitrine__ficha"); // celular: nomes e texto do projeto, embaixo da lente
    conta.setAttribute("aria-hidden", "true");
    listaTipos.setAttribute("aria-hidden", "true");
    itens.forEach((item, i) => {
      const botao = cria("button", "", cria("li", "", listaNomes));
      botao.type = "button";
      botao.textContent = textos[i].querySelector("h3").textContent;
      botao.addEventListener("click", () => {
        const offset = item.offsetHeight / 2 - meio();
        if (rolagem) rolagem.scrollTo(item, { offset });
        else scrollTo({ top: item.getBoundingClientRect().top + scrollY + offset, behavior: reduced ? "auto" : "smooth" });
      });
      cria("li", "", listaTipos).textContent = textos[i].querySelector(".vitrine__tipo").textContent;
    });

    // altura da tela em que o projeto fica no centro: no celular, o meio da lente
    const filme = vitrine.querySelector(".vitrine__filme");
    const meio = () => (vitrine.classList.contains("is-palco")
      ? parseFloat(getComputedStyle(filme).paddingTop) + itens[0].offsetHeight / 2
      : innerHeight / 2);

    let ativo = -1;
    const ativa = (n) => {
      if (n === ativo) return;
      ativo = n;
      itens.forEach((item, i) => {
        const linhas = [listaNomes.children[i], listaTipos.children[i]];
        [item, textos[i], ...linhas].forEach((el) => el.classList.toggle("is-ativo", i === n));
        linhas.forEach((el) => el.style.setProperty("--d", Math.abs(i - n)));
        linhas[0].firstElementChild.setAttribute("aria-current", String(i === n));
      });
      conta.textContent = `${String(n + 1).padStart(2, "0")} / ${String(itens.length).padStart(2, "0")}`;
      // celular: o nome ativo encosta na esquerda, até a lista chegar ao fim
      const fim = Math.min(0, nomes.clientWidth - listaNomes.offsetWidth);
      listaNomes.style.setProperty("--x", `${Math.max(fim, -listaNomes.children[n].offsetLeft)}px`);
    };
    let pedido = 0;
    const mede = () => {
      pedido = 0;
      const centro = meio();
      const distancias = itens.map((item) => {
        const r = item.getBoundingClientRect();
        return Math.abs(r.top + r.height / 2 - centro);
      });
      ativa(distancias.indexOf(Math.min(...distancias)));
    };
    const aoRolar = () => { pedido ||= requestAnimationFrame(mede); };

    const tela = matchMedia("(min-width: 1024px) and (min-height: 600px)");
    const celular = matchMedia("(max-width: 1023px) and (min-height: 480px)");
    const monta = () => {
      const palco = !tela.matches && celular.matches && !reduced;
      vitrine.classList.toggle("is-lateral", tela.matches);
      vitrine.classList.toggle("is-palco", palco);
      ativo = -1;
      if (tela.matches || palco) {
        if (palco) {
          tipos.remove();
          ficha.append(nomes, conta, caixa);
          vitrine.append(ficha);
        } else {
          ficha.remove();
          nomes.append(conta);
          tipos.append(caixa);
          vitrine.prepend(nomes);
          vitrine.append(tipos);
        }
        caixa.append(...textos);
        addEventListener("scroll", aoRolar, { passive: true });
        addEventListener("resize", aoRolar);
        mede();
      } else {
        [nomes, tipos, ficha].forEach((el) => el.remove());
        itens.forEach((item, i) => item.append(textos[i]));
        removeEventListener("scroll", aoRolar);
        removeEventListener("resize", aoRolar);
      }
    };
    [tela, celular].forEach((m) => m.addEventListener("change", monta));
    monta();
  }

  /* ---------- Lente da vitrine: as imagens se abrem no alto e no pé da tela ----------
     1º passo: desenha a faixa de imagens, reta, numa textura. 2º passo: desenha a textura na
     tela, alargando as pontas; cada cor abre um pouco diferente, o que dá o desfoque e o
     arco-íris nas bordas. Só redesenha quando algo muda. Os links continuam no HTML, por cima. */
  function initLente() {
    const vitrine = document.getElementById("vitrine");
    if (!vitrine || reduced) return;
    let fundo = corDoFundo();
    const itens = [...vitrine.querySelectorAll(".vitrine__item")];
    const imagens = itens.map((item) => item.querySelector("img"));
    const canvas = document.createElement("canvas");
    canvas.className = "vitrine__lente";
    canvas.setAttribute("aria-hidden", "true");
    const gl = canvas.getContext("webgl", { alpha: false, antialias: false });
    if (!gl) return;

    const programa = (vertice, fragmento) => {
      const p = gl.createProgram();
      [[gl.VERTEX_SHADER, vertice], [gl.FRAGMENT_SHADER, fragmento]].forEach(([tipo, fonte]) => {
        const s = gl.createShader(tipo);
        gl.shaderSource(s, fonte);
        gl.compileShader(s);
        gl.attachShader(p, s);
      });
      gl.bindAttribLocation(p, 0, "p");
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
        console.warn("Lente da vitrine não compilou:", gl.getProgramInfoLog(p));
        return null;
      }
      const u = {};
      for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
        const { name } = gl.getActiveUniform(p, i);
        u[name] = gl.getUniformLocation(p, name);
      }
      return { p, u };
    };
    // p vai de 0 a 1; faixa = começo e fim da imagem na altura da tela (0 = topo)
    const reto = programa(
      "attribute vec2 p; uniform vec2 faixa; varying vec2 uv; void main() { uv = p; gl_Position = vec4(p.x * 2.0 - 1.0, 1.0 - 2.0 * mix(faixa.x, faixa.y, p.y), 0.0, 1.0); }",
      "precision mediump float; uniform sampler2D foto; uniform vec3 fundo; uniform float luz; varying vec2 uv; void main() { gl_FragColor = vec4(mix(fundo, texture2D(foto, uv).rgb, luz), 1.0); }",
    );
    const lente = programa(
      "attribute vec2 p; void main() { gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }",
      `precision highp float;
      uniform sampler2D filme;
      uniform vec2 tela;    // px do canvas
      uniform float meia;   // metade da largura da imagem
      uniform float abre;   // quanto cada lado se abre na ponta
      uniform float forca;  // separação das cores (cresce com a velocidade da rolagem)
      uniform vec2 some;    // apaga as pontas enquanto a vitrine entra ou sai da tela (topo, pé)
      uniform vec3 fundo;
      const float RETO = 0.6; // até aqui (0 = meio, 1 = ponta) a imagem não distorce
      float ruido(vec2 v) { return fract(sin(dot(v, vec2(12.9898, 78.233))) * 43758.5453); }
      void main() {
        float dx = gl_FragCoord.x - tela.x * 0.5;
        float y = gl_FragCoord.y / tela.y * 2.0 - 1.0;
        float t = max(0.0, (abs(y) - RETO) / (1.0 - RETO)) * 0.97;
        float curva = 1.0 - sqrt(max(0.0, 1.0 - t * t));
        vec3 soma = vec3(0.0);
        vec3 pesos = vec3(0.0);
        float grao = ruido(gl_FragCoord.xy);
        for (int i = 0; i < 16; i++) {
          float s = (float(i) + grao) / 16.0;
          float k = 1.0 + (s - 0.5) * forca * t;
          float largura = meia + abre * curva * k;
          float v = sign(y) * (abs(y) - (1.0 - RETO) * t * t * 0.32 * k);
          vec3 cor = texture2D(filme, vec2(dx / largura, v) * 0.5 + 0.5).rgb;
          cor = mix(fundo, cor, clamp(largura - abs(dx) + 0.5, 0.0, 1.0));
          vec3 peso = max(vec3(0.0), 1.0 - abs(vec3(s) - vec3(0.85, 0.5, 0.15)) * 2.6);
          soma += cor * peso;
          pesos += peso;
        }
        vec3 cor = soma / pesos;
        float topo = 1.0 - some.x * smoothstep(0.45, 1.0, y);
        float pe = 1.0 - some.y * smoothstep(0.45, 1.0, -y);
        gl_FragColor = vec4(mix(fundo, cor, topo * pe), 1.0);
      }`,
    );
    if (!reto || !lente) return;

    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const textura = () => {
      const tx = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tx);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return tx;
    };
    const filme = textura();
    const quadro = gl.createFramebuffer();

    let fotos = null; // texturas das imagens, depois de carregadas
    let carregando = false;
    let visivel = false;
    let pedido = 0;
    let anterior = "";
    let topoAntes = 0;
    let velocidade = 0;
    let larguraFilme = 0;
    const APAGADO = 0.78; // brilho dos projetos vizinhos (o ativo é 1)
    const luzes = itens.map(() => APAGADO);

    const noPalco = () => vitrine.classList.contains("is-palco");
    const ligada = () => noPalco() || vitrine.classList.contains("is-lateral");

    const carrega = async () => {
      if (carregando) return;
      carregando = true;
      try {
        const prontas = await Promise.all(imagens.map(async (img) => {
          img.loading = "eager";
          await img.decode();
          // reduz e corta em 3:2 antes de subir: fica nítido e leve na placa de vídeo
          const c = document.createElement("canvas");
          c.width = noPalco() ? 1050 : 1500;
          c.height = c.width / 1.5;
          const escala = Math.max(c.width / img.naturalWidth, c.height / img.naturalHeight);
          const [l, a] = [img.naturalWidth * escala, img.naturalHeight * escala];
          const x = c.getContext("2d");
          x.imageSmoothingQuality = "high";
          x.drawImage(img, (c.width - l) / 2, (c.height - a) / 2, l, a);
          return c;
        }));
        fotos = prontas.map((c) => {
          const tx = textura();
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, c);
          return tx;
        });
        vitrine.classList.add("is-lente");
        anterior = "";
      } catch (erro) {
        console.warn("Lente da vitrine desligada:", erro);
      }
    };

    const anda = () => {
      pedido = visivel ? requestAnimationFrame(anda) : 0;
      if (!fotos || !ligada()) return;
      const base = canvas.getBoundingClientRect();
      const caixas = itens.map((item) => item.getBoundingClientRect());
      if (!base.height) return;

      // no celular cada projeto ocupa mais rolagem do que a altura da imagem: dá tempo de ler o texto
      const palco = noPalco();
      const largura = palco ? imagens[0].parentElement.offsetWidth : caixas[0].width;
      const altura = palco ? largura / 1.5 : caixas[0].height;
      const centro = base.top + base.height / 2;
      const topo = palco ? centro - ((centro - caixas[0].top) / caixas[0].height) * altura : caixas[0].top;
      const passo = anterior ? Math.min(60, Math.abs(topo - topoAntes)) : 0;
      topoAntes = topo;
      velocidade += (passo - velocidade) * 0.12;
      if (velocidade < 0.05) velocidade = 0;
      itens.forEach((item, i) => {
        const alvo = item.classList.contains("is-ativo") ? 1 : APAGADO;
        luzes[i] += (alvo - luzes[i]) * 0.1;
        if (Math.abs(alvo - luzes[i]) < 0.004) luzes[i] = alvo;
      });

      const dpr = Math.min(devicePixelRatio || 1, 1.5);
      const [W, H] = [Math.round(base.width * dpr), Math.round(base.height * dpr)];
      const F = Math.round(largura * dpr);
      const estado = [W, H, F, topo, base.top, velocidade.toFixed(2), luzes.map((l) => l.toFixed(3))].join();
      if (estado === anterior) return;
      anterior = estado;
      if (canvas.width !== W || canvas.height !== H || larguraFilme !== F) {
        canvas.width = W;
        canvas.height = H;
        larguraFilme = F;
        gl.bindTexture(gl.TEXTURE_2D, filme);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, F, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.bindFramebuffer(gl.FRAMEBUFFER, quadro);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, filme, 0);
      }

      // 1º passo: a faixa reta. Antes da primeira imagem vem a última, e depois da última, a primeira
      gl.bindFramebuffer(gl.FRAMEBUFFER, quadro);
      gl.viewport(0, 0, F, H);
      gl.clearColor(...fundo, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(reto.p);
      gl.uniform3fv(reto.u.fundo, fundo);
      const n = itens.length;
      for (let i = -2; i <= n + 1; i++) {
        const y0 = (topo - base.top + i * altura) / base.height;
        const y1 = y0 + altura / base.height;
        if (y1 < 0 || y0 > 1) continue;
        const k = (i + n) % n;
        gl.bindTexture(gl.TEXTURE_2D, fotos[k]);
        gl.uniform2f(reto.u.faixa, y0, y1);
        gl.uniform1f(reto.u.luz, i === k ? luzes[k] : APAGADO);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }

      // 2º passo: a lente
      const lateral = (W - F) / 2;
      const limita = (v) => Math.min(1, Math.max(0, v / 160));
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, W, H);
      gl.useProgram(lente.p);
      gl.uniform3fv(lente.u.fundo, fundo);
      gl.bindTexture(gl.TEXTURE_2D, filme);
      gl.uniform2f(lente.u.tela, W, H);
      gl.uniform1f(lente.u.meia, F / 2);
      gl.uniform1f(lente.u.abre, palco ? F * 0.5 : Math.min(lateral * 0.95, F * 0.5));
      gl.uniform1f(lente.u.forca, 0.55 + velocidade * 0.012);
      gl.uniform2f(lente.u.some, limita(base.top), palco ? 0.4 : limita(innerHeight - base.bottom));
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };

    vitrine.prepend(canvas);
    document.addEventListener("tema", () => {
      fundo = corDoFundo();
      anterior = "";
      cancelAnimationFrame(pedido);
      anda();
    });
    canvas.addEventListener("webglcontextlost", () => {
      visivel = false;
      fotos = null;
      vitrine.classList.remove("is-lente");
    });
    // carrega as imagens uma tela antes de a vitrine aparecer
    new IntersectionObserver(([e]) => {
      visivel = e.isIntersecting;
      if (!visivel) return;
      if (ligada()) carrega();
      pedido ||= requestAnimationFrame(anda);
    }, { rootMargin: "100% 0px" }).observe(vitrine);
    // janela que cresce e passa para o modo de computador com a vitrine já na tela
    addEventListener("resize", () => { if (visivel && ligada()) carrega(); });
  }

  /* ---------- Cursor com o texto do link sobre as imagens da vitrine (só com mouse) ---------- */
  function initCursor() {
    const alvos = document.querySelectorAll("[data-cursor]");
    if (!alvos.length || !matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    const cursor = document.createElement("div");
    cursor.className = "cursor";
    cursor.setAttribute("aria-hidden", "true");
    document.body.append(cursor);
    alvos.forEach((alvo) => {
      alvo.addEventListener("pointermove", (e) => {
        cursor.textContent = alvo.dataset.cursor;
        cursor.style.transform = `translate(${e.clientX + 16}px, ${e.clientY + 16}px)`;
        cursor.classList.add("is-visivel");
      });
      alvo.addEventListener("pointerleave", () => cursor.classList.remove("is-visivel"));
    });
  }

  /* ---------- Arte abstrata em WebGL: dobras de luz laranja vistas por um vidro canelado ----------
     Desenha em baixa resolução, a 30 quadros por segundo e só enquanto está na tela. Com movimento
     reduzido, desenha um quadro. Sem WebGL, fica o degradê do CSS. */
  function initArte() {
    const VERTICE = "attribute vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }";
    const FRAGMENTO = `
      precision highp float;
      uniform vec2 tela;
      uniform float tempo;
      uniform vec3 fundo;
      uniform float claro; // 1 no modo claro
      float ruido(vec2 v) { return fract(sin(dot(v, vec2(12.9898, 78.233))) * 43758.5453); }
      void main() {
        vec2 uv = gl_FragCoord.xy / tela;
        float razao = tela.x / tela.y;
        // vidro canelado: cada faixa vertical desloca a imagem de trás
        float faixas = max(10.0, 26.0 * min(1.0, razao));
        float f = fract(uv.x * faixas);
        float emPe = 1.0 - smoothstep(0.6, 1.0, razao); // 1 no celular
        vec2 q = vec2((uv.x + (f - 0.5) * 0.07) * razao * (1.0 + emPe * 1.6), uv.y);
        float t = tempo * 0.12;
        q += 0.22 * vec2(sin(q.y * 3.1 + t * 1.7), cos(q.x * 2.3 - t * 1.3));
        q += 0.10 * vec2(sin(q.y * 6.3 - t * 2.1), cos(q.x * 5.1 + t));
        float dobra = 0.5 + 0.5 * sin(q.x * 2.6 + q.y * 3.4 + t * 2.0);
        float luz = pow(dobra, 3.0);
        float brilho = pow(dobra, 16.0);
        // escuro no meio, onde fica o texto; aceso nas laterais
        float lado = smoothstep(0.16, 0.62, abs(uv.x - 0.5) * 1.25);
        // tela em pé: o texto ocupa a largura toda, então a luz sobe do pé e desce do topo
        lado = max(lado, emPe * smoothstep(0.16, 0.36, abs(uv.y - 0.6)));
        float forca = mix(0.10 + emPe * 0.16, 1.0 + emPe * 0.25, lado);
        vec3 cor = fundo;
        cor += vec3(1.0, 0.18, 0.0) * luz * forca * 0.7;
        cor += vec3(1.0, 0.62, 0.42) * brilho * forca * lado * 0.28;
        cor *= 0.86 + 0.14 * f;
        // no claro a luz não soma (estouraria no branco): o laranja tinge o fundo
        vec3 tinta = mix(fundo, vec3(1.0, 0.36, 0.12), min(1.0, luz * forca * 0.85));
        tinta = mix(tinta, vec3(1.0, 0.18, 0.0), brilho * forca * lado * 0.6) * (0.97 + 0.03 * f);
        cor = mix(cor, tinta, claro);
        cor += (ruido(gl_FragCoord.xy) - 0.5) * 0.045;
        gl_FragColor = vec4(cor, 1.0);
      }`;

    document.querySelectorAll(".arte").forEach((arte, indice) => {
      const canvas = document.createElement("canvas");
      const gl = canvas.getContext("webgl", { alpha: false, antialias: false, powerPreference: "low-power" });
      if (!gl) return;
      const programa = gl.createProgram();
      [[gl.VERTEX_SHADER, VERTICE], [gl.FRAGMENT_SHADER, FRAGMENTO]].forEach(([tipo, fonte]) => {
        const s = gl.createShader(tipo);
        gl.shaderSource(s, fonte);
        gl.compileShader(s);
        gl.attachShader(programa, s);
      });
      gl.linkProgram(programa);
      if (!gl.getProgramParameter(programa, gl.LINK_STATUS)) {
        console.warn("Arte do fundo não compilou:", gl.getProgramInfoLog(programa));
        return;
      }
      gl.useProgram(programa);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      const p = gl.getAttribLocation(programa, "p");
      gl.enableVertexAttribArray(p);
      gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0);
      const uTela = gl.getUniformLocation(programa, "tela");
      const uTempo = gl.getUniformLocation(programa, "tempo");
      const uFundo = gl.getUniformLocation(programa, "fundo");
      const uClaro = gl.getUniformLocation(programa, "claro");
      const pintaTema = () => {
        const fundo = corDoFundo();
        gl.uniform3fv(uFundo, fundo);
        gl.uniform1f(uClaro, fundo[0] > 0.5 ? 1 : 0);
      };
      pintaTema();
      arte.append(canvas);
      arte.classList.add("is-viva");

      const desenha = (ms) => {
        gl.uniform1f(uTempo, ms / 1000 + 8 + indice * 20);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      };
      let quadro = 0;
      let ultimo = 0;
      document.addEventListener("tema", () => { pintaTema(); desenha(ultimo); });
      const anda = (ms) => {
        quadro = requestAnimationFrame(anda);
        if (ms - ultimo < 32) return;
        ultimo = ms;
        desenha(ms);
      };
      const para = () => { cancelAnimationFrame(quadro); quadro = 0; };

      new ResizeObserver(() => {
        canvas.width = Math.max(1, Math.round(arte.clientWidth * 0.6));
        canvas.height = Math.max(1, Math.round(arte.clientHeight * 0.6));
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.uniform2f(uTela, canvas.width, canvas.height);
        desenha(ultimo);
      }).observe(arte);
      canvas.addEventListener("webglcontextlost", () => {
        para();
        canvas.remove();
        arte.classList.remove("is-viva");
      });
      if (reduced) return;
      new IntersectionObserver(([e]) => {
        para();
        if (e.isIntersecting && canvas.isConnected) quadro = requestAnimationFrame(anda);
      }).observe(arte);
    });
  }

  /* ---------- WhatsApp fixo: some enquanto o rodapé está na tela ---------- */
  /* ---------- Toque: sem mouse não há hover, então as cores do título se separam quando ele entra na tela ---------- */
  function initTitulos() {
    if (reduced || !matchMedia("(hover: none)").matches) return;
    const olho = new IntersectionObserver((entradas) => entradas.forEach((e) => {
      if (!e.isIntersecting) return;
      e.target.classList.add("separa");
      olho.unobserve(e.target);
    }), { rootMargin: "0px 0px -18% 0px", threshold: 0.6 });
    document.querySelectorAll(".hero__title, .work-intro h2, .section-title, .faq__intro h2, .final__intro h2").forEach((el) => olho.observe(el));
  }
  function initWhatsapp() {
    const botao = document.querySelector(".whatsapp-float");
    const rodape = document.querySelector("footer");
    if (!botao || !rodape) return;
    const cobertos = new Set();
    const esconde = (alvo, rootMargin, vale = () => true) => new IntersectionObserver(([e]) => {
      cobertos[e.isIntersecting && vale() ? "add" : "delete"](alvo);
      botao.classList.toggle("is-oculto", cobertos.size > 0);
    }, { rootMargin }).observe(alvo);
    esconde(rodape, "0px 0px -76px 0px");
    // no celular o botão cobriria o texto do projeto, que fica no pé da tela
    const vitrine = document.getElementById("vitrine");
    if (vitrine) esconde(vitrine, "-80% 0px -22px 0px", () => vitrine.classList.contains("is-palco"));
  }

  /* ---------- Projetos: cards empilhados (mecânica do uxfol.io) ----------
     Enquanto o próximo card sobe do pé da tela até grudar (top 104px), o card de baixo
     encolhe de 1 para 0.95. A película escura (até 2.5%) começa 54px depois que ele grudou. */
  function initProjects() {
    const STICKY_TOP = 104;
    const STEP = 532 + 40; // altura do card + espaço entre cards

    gsap.matchMedia().add("(min-width: 1024px)", () => {
      const cards = [...document.querySelectorAll(".feature-card")];
      cards.slice(0, -1).forEach((card, i) => {
        const next = cards[i + 1];
        ScrollTrigger.create({
          trigger: next,
          start: "top bottom",
          end: `top ${STICKY_TOP}px`,
          scrub: true,
          onRefresh: (self) => card.style.setProperty("--feature-card-scale", (1 - 0.05 * self.progress).toFixed(4)),
          onUpdate: (self) => card.style.setProperty("--feature-card-scale", (1 - 0.05 * self.progress).toFixed(4)),
        });
        ScrollTrigger.create({
          trigger: next,
          start: `top ${STICKY_TOP + STEP - 54}px`,
          end: `top ${STICKY_TOP}px`,
          scrub: true,
          onRefresh: (self) => card.style.setProperty("--feature-card-overlay-opacity", (0.025 * self.progress).toFixed(4)),
          onUpdate: (self) => card.style.setProperty("--feature-card-overlay-opacity", (0.025 * self.progress).toFixed(4)),
        });
      });
      return () => cards.forEach((c) => {
        c.style.removeProperty("--feature-card-scale");
        c.style.removeProperty("--feature-card-overlay-opacity");
      });
    });
  }

  /* ---------- Formulário ---------- */
  /* ---------- Análise: cliques no WhatsApp e nos botões de orçamento ---------- */
  function initTracking() {
    document.addEventListener("click", (e) => {
      const link = e.target.closest("a[href]");
      if (!link) return;
      const href = link.getAttribute("href");
      if (href.includes("wa.me/")) {
        const origem = link.classList.contains("whatsapp-float") ? "botao_flutuante" : link.closest("footer") ? "rodape" : "pagina";
        rastreia("whatsapp_clique", { origem });
      } else if (/#orcamento$/.test(href)) {
        rastreia("orcamento_clique", { botao: link.textContent.trim().slice(0, 40) });
      }
    });
  }

  /* ---------- Formulário de orçamento: envia por e-mail (FormSubmit) ----------
     O pedido chega em ENVIO_PARA; o cliente recebe uma confirmação automática no
     e-mail que digitou. No primeiro envio o FormSubmit manda um e-mail de ativação
     para ENVIO_PARA: é só clicar no link uma vez. */
  function initForm() {
    const form = document.getElementById("form-orcamento");
    const status = document.getElementById("form-status");
    if (!form) return; // páginas de serviço não têm formulário

    const ENVIO_PARA = "esdras.dsgn@gmail.com";
    const ENDPOINT = `https://formsubmit.co/ajax/${ENVIO_PARA}`;
    const WHATSAPP = "https://wa.me/5561983586190";
    const button = form.querySelector(".form__submit");
    const buttonHtml = button.innerHTML;

    const mostra = (tipo, html) => {
      status.hidden = false;
      status.dataset.tipo = tipo; // "erro" | "ok" | "enviando"
      status.innerHTML = html;
    };

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const invalid = [...form.elements].find((el) => el.willValidate && !el.checkValidity());
      if (invalid) {
        const label = form.querySelector(`label[for="${invalid.id}"]`)?.textContent.replace(" *", "");
        const motivo = invalid.type === "email" && invalid.value ? `Confira o e-mail digitado.` : `Preencha o campo "${label}" para enviar.`;
        mostra("erro", motivo);
        invalid.focus();
        return;
      }

      const dados = Object.fromEntries(new FormData(form));
      if (dados._honey) return; // campo-armadilha preenchido: robô

      const corpo = {
        Nome: dados.nome,
        email: dados.email, // o FormSubmit usa este campo para o "responder" e para a confirmação
        Telefone: dados.telefone || "Não informado",
        Empresa: dados.empresa || "Não informada",
        "Serviço de interesse": dados.servico,
        Mensagem: dados.mensagem,
        _subject: `Novo pedido de orçamento pelo site: ${dados.nome}`,
        _template: "table",
        _captcha: "false",
        _autoresponse:
          "Olá! Recebi o seu pedido de orçamento na Reload Estúdios. Vou responder em até 24h, de segunda a sexta, das 9h às 18h. Se preferir, fale comigo no WhatsApp: (61) 98358-6190.",
      };

      // Se o envio falhar, o cliente manda o mesmo pedido pelo WhatsApp, já escrito.
      const pedido = [
        "Olá! Quero um orçamento da Reload Estúdios.",
        `Nome: ${dados.nome}`,
        `E-mail: ${dados.email}`,
        dados.telefone && `Telefone: ${dados.telefone}`,
        dados.empresa && `Empresa: ${dados.empresa}`,
        `Serviço: ${dados.servico}`,
        `Mensagem: ${dados.mensagem}`,
      ].filter(Boolean).join("\n");
      const falhou = `O envio por e-mail está fora do ar agora. O seu pedido já está escrito: <a href="${WHATSAPP}?text=${encodeURIComponent(pedido)}" target="_blank" rel="noopener">enviar pelo WhatsApp</a>.`;

      button.disabled = true;
      button.textContent = "ENVIANDO...";
      mostra("enviando", "Enviando o seu pedido...");

      try {
        const resposta = await fetch(ENDPOINT, {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify(corpo),
          signal: AbortSignal.timeout(15000), // serviço fora do ar: não deixa o cliente esperando
        });
        const json = await resposta.json().catch(() => ({}));
        // Antes da ativação o FormSubmit responde "needs Activation" e não entrega o pedido.
        if (/activat/i.test(json.message || "")) {
          mostra("erro", falhou);
          return;
        }
        if (!resposta.ok || String(json.success) !== "true") throw new Error(json.message || `HTTP ${resposta.status}`);
        form.reset();
        mostra("ok", "Pedido enviado! Enviei uma confirmação para o seu e-mail e respondo em até 24h.");
        // só o serviço escolhido: nome, e-mail e mensagem do cliente não vão para a análise
        rastreia("orcamento_enviado", { servico: dados.servico });
      } catch (erro) {
        console.error("Falha no envio do formulário:", erro);
        mostra("erro", falhou);
      } finally {
        button.disabled = false;
        button.innerHTML = buttonHtml;
      }
    });
  }
})();
