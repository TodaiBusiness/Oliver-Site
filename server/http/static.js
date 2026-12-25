/* =========================================================================
   Auxiliares do servidor de produção (server.js), isolados aqui para serem
   testáveis sem subir o processo: caminho estático seguro, status do fallback
   da SPA e leitura do corpo da requisição.
   ========================================================================= */

import { createHash } from 'node:crypto';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { seoFor } from '../../shared/seo.js';

/**
 * Resolve o caminho pedido DENTRO de `dist`.
 * · null      → tentativa de sair da pasta (`../`): path traversal.
 * · undefined → percent-encoding inválido (`%E0%A4%A`): o chamador responde 400.
 */
export function caminhoEstatico(dist, pathname) {
  let decodificado;
  try {
    decodificado = decodeURIComponent(pathname);
  } catch {
    return undefined;
  }
  const alvo = resolve(join(dist, normalize(decodificado)));

  if (alvo !== dist && !alvo.startsWith(dist + sep)) return null;
  return alvo;
}

/** Pastas de imagem e vídeo do site: mudam pouco e o nome não traz hash. */
const MIDIA = /^\/(sistema|celular|projects)\//;

/**
 * Quanto tempo o navegador guarda o arquivo.
 * · /assets traz hash no nome: para sempre.
 * · imagens e vídeos: um dia sem perguntar, depois confere pelo ETag.
 * · o resto (theme-init.js, robots.txt): pergunta sempre, e recebe 304 se não mudou.
 */
export function cacheDoArquivo(pathname) {
  if (pathname.startsWith('/assets/')) return 'public, max-age=31536000, immutable';
  if (MIDIA.test(pathname)) return 'public, max-age=86400, stale-while-revalidate=604800';
  return 'no-cache';
}

/** Impressão digital do conteúdo: não depende da data do arquivo, que muda a cada imagem Docker. */
export const etagDe = (conteudo) => `"${createHash('sha1').update(conteudo).digest('base64url')}"`;

/** O navegador já tem esta versão? (`If-None-Match`, com lista, `*` e prefixo `W/`.) */
export function naoMudou(ifNoneMatch, etag) {
  if (typeof ifNoneMatch !== 'string') return false;
  return ifNoneMatch.split(',').some((parte) => {
    const valor = parte.trim().replace(/^W\//, '');
    return valor === '*' || valor === etag;
  });
}

/**
 * Status do fallback da SPA. Caminho com extensão de arquivo que não existe
 * (/assets/x.js, /favicon.ico) é 404 sem HTML; rota que o React não conhece
 * também sai 404, mas com o HTML da SPA para o React mostrar a página 404.
 */
export function statusDaSpa(pathname) {
  if (extname(pathname)) return 404;
  return seoFor(pathname).notFound ? 404 : 200;
}

/**
 * Lê o corpo juntando Buffers e decodificando UTF-8 só no fim (decodificar
 * pedaço a pedaço corrompe caractere multibyte cortado entre dois pedaços).
 * Mede BYTES. Acima do limite devolve `{ tooLarge: true }` e para de ler — sem
 * `destroy()`, para o chamador ainda poder responder 413 no mesmo socket.
 */
export function lerCorpo(request, maxBytes) {
  return new Promise((resolvePromise) => {
    const pedacos = [];
    let total = 0;
    let encerrado = false;

    const terminar = (resultado) => {
      if (encerrado) return;
      encerrado = true;
      resolvePromise(resultado);
    };

    request.on('data', (pedaco) => {
      if (encerrado) return;
      total += pedaco.length;
      if (total > maxBytes) {
        pedacos.length = 0;
        request.pause();
        terminar({ body: '', tooLarge: true });
        return;
      }
      pedacos.push(pedaco);
    });
    request.on('end', () =>
      terminar({ body: Buffer.concat(pedacos).toString('utf8'), tooLarge: false })
    );
    request.on('error', () => terminar({ body: '', tooLarge: false }));
    request.on('close', () =>
      terminar({ body: Buffer.concat(pedacos).toString('utf8'), tooLarge: false })
    );
  });
}
