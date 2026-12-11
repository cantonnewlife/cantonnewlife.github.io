/**
 * Lightweight, zero-dependency, XSS-safe Markdown + YAML frontmatter parser
 * Used to render content/about.md and content/sermons/*.md directly on GitHub Pages.
 */

window.ChurchMarkdown = (function () {
  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function unquoteYaml(val) {
    const s = String(val ?? '').trim();
    if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
      if (s.startsWith('"')) {
        try {
          return JSON.parse(s);
        } catch {
          return s.slice(1, -1);
        }
      }
      return s.slice(1, -1).replace(/''/g, "'");
    }
    return s;
  }

  function normalizePastedText(raw) {
    return String(raw || '')
      .replace(/\r\n/g, '\n')
      .replace(/\u2028/g, '\n')
      .replace(/\u2029/g, '\n\n')
      .replace(/[\u200B-\u200D\uFEFF]/g, '')
      .replace(/\u00A0/g, ' ');
  }

  function parseFrontmatter(raw) {
    const normalized = normalizePastedText(raw);
    const match = normalized.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
    if (!match) {
      return { data: {}, body: normalized.trim() };
    }

    const rawYaml = match[1];
    const body = match[2].trim();
    const data = {};
    const lines = rawYaml.split('\n');
    let currentArrayKey = null;

    for (const line of lines) {
      if (!line.trim() || line.trim().startsWith('#')) continue;
      const listMatch = line.match(/^\s*-\s+(.*)$/);
      if (listMatch && currentArrayKey) {
        data[currentArrayKey].push(unquoteYaml(listMatch[1]));
        continue;
      }
      currentArrayKey = null;
      const kv = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
      if (!kv) continue;
      const key = kv[1];
      const val = kv[2].trim();
      if (val === '') {
        data[key] = [];
        currentArrayKey = key;
      } else if (val === '[]') {
        data[key] = [];
      } else if (val.startsWith('[') && val.endsWith(']')) {
        const inner = val.slice(1, -1).trim();
        data[key] = inner ? inner.split(',').map(unquoteYaml) : [];
      } else if (val === 'true' || val === 'false') {
        data[key] = val === 'true';
      } else if (/^\d+$/.test(val)) {
        data[key] = Number(val);
      } else {
        data[key] = unquoteYaml(val);
      }
    }

    return { data, body };
  }

  function isSafeHref(url) {
    return /^(https?:\/\/|mailto:|tel:|\/|#|\.)/i.test(url.trim());
  }

  function renderInline(text) {
    // Preserve explicit <br> tags that sometimes appear from rich-text paste before escaping HTML
    const preBreaks = normalizePastedText(text).replace(/<br\s*\/?>/gi, '\n');

    // 1. Escape raw HTML first so no untrusted tags can ever execute
    let s = escapeHtml(preBreaks);

    // 2. Protect inline code and Markdown links with tokens so emphasis regexes never mangle URLs/code
    const tokens = [];
    const stash = (html) => {
      const idx = tokens.length;
      tokens.push(html);
      return `\u0000T${idx}\u0000`;
    };

    s = s.replace(/`([^`]+)`/g, (_, code) => stash(`<code>${code}</code>`));

    s = s.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, label, rawUrl) => {
      const url = rawUrl.replace(/&amp;/g, '&').trim();
      if (!isSafeHref(url)) return label;
      const external = /^https?:\/\//i.test(url) ? ' target="_blank" rel="noopener noreferrer"' : '';
      return stash(`<a href="${escapeHtml(url)}"${external}>${label}</a>`);
    });

    // 3. Bold (**text**)
    s = s.replace(/\*\*([\s\S]+?)\*\*/g, '<strong>$1</strong>');

    // 4. Italic (*text*) — allows multi-line scripture quotes inside a paragraph
    s = s.replace(/(^|[^\w*])\*([^\s*](?:[\s\S]*?[^\s*])?)\*(?!\w)/g, '$1<em>$2</em>');

    // 5. Restore protected code/link tokens
    s = s.replace(/\u0000T(\d+)\u0000/g, (_, idx) => tokens[Number(idx)] || '');

    // 6. Soft line breaks inside a paragraph
    s = s.replace(/  \n/g, '<br>').replace(/\n/g, '<br>');

    return s;
  }

  function renderMarkdown(md) {
    const normalized = normalizePastedText(md).trim();
    if (!normalized) return '';

    const blocks = normalized.split(/\n{2,}/);
    const htmlParts = [];

    for (const rawBlock of blocks) {
      const block = rawBlock.trim();
      if (!block) continue;

      // Horizontal rule
      if (/^(?:---+|\*\*\*+|___+)$/.test(block)) {
        htmlParts.push('<hr>');
        continue;
      }

      // Headings
      const headingMatch = block.match(/^(#{1,4})\s+(.+)$/);
      if (headingMatch) {
        const level = Math.min(4, Math.max(2, headingMatch[1].length));
        htmlParts.push(`<h${level}>${renderInline(headingMatch[2].trim())}</h${level}>`);
        continue;
      }

      // Blockquote
      const lines = block.split('\n');
      if (lines.every((l) => l.trim().startsWith('>'))) {
        const inner = lines.map((l) => l.replace(/^\s*>\s?/, '')).join('\n');
        htmlParts.push(`<blockquote><p>${renderInline(inner)}</p></blockquote>`);
        continue;
      }

      // Unordered list
      if (lines.every((l) => /^\s*[-*+]\s+/.test(l))) {
        const items = lines
          .map((l) => `<li>${renderInline(l.replace(/^\s*[-*+]\s+/, '').trim())}</li>`)
          .join('');
        htmlParts.push(`<ul>${items}</ul>`);
        continue;
      }

      // Ordered list
      if (lines.every((l) => /^\s*\d+\.\s+/.test(l))) {
        const items = lines
          .map((l) => `<li>${renderInline(l.replace(/^\s*\d+\.\s+/, '').trim())}</li>`)
          .join('');
        htmlParts.push(`<ol>${items}</ol>`);
        continue;
      }

      // Standard paragraph
      htmlParts.push(`<p>${renderInline(block)}</p>`);
    }

    return htmlParts.join('\n');
  }

  return {
    parseFrontmatter,
    renderMarkdown,
  };
})();
