import sanitize from 'sanitize-html'
import type { Card, Article, Section } from './db'

// Only legacy editorial fragments use HTML. All controls and templates are React.
export function clean(source: string) {
  const colors = [/^[#\w]+$/, /^rgba?\([\d\s.,%]+\)$/i]
  return sanitize(source, {
    allowedTags: [
      'p',
      'span',
      'a',
      'div',
      'br',
      'img',
      'em',
      'ul',
      'ol',
      'li',
      'strong',
      'h2',
      'h3',
      'code',
      'b',
      'i',
      'u',
    ],
    allowedAttributes: {
      '*': ['style', 'lang', 'align'],
      a: ['href', 'title', 'target', 'rel'],
      img: ['src', 'alt', 'border', 'width', 'height', 'hspace', 'align'],
    },
    allowedStyles: {
      '*': {
        'font-family': [/^[\p{L}\s'",-]+$/u],
        'font-size': [/^[\w.%+-]+$/],
        'font-weight': [/^[\w-]+$/],
        'font-style': [/^[\w-]+$/],
        color: colors,
        'background-color': colors,
        'text-align': [/^[a-z]+$/i],
        margin: [/^[\w.%\s-]+$/],
      },
    },
    allowedSchemes: ['https', 'http', 'mailto', 'tel'],
    allowProtocolRelative: false,
    transformTags: {
      a: sanitize.simpleTransform('a', { rel: 'noopener' }),
      '*': (tagName, attribs) => {
        // Word-generated HTML uses MARGIN and FONT-SIZE. Normalize names before filtering.
        if (attribs.style)
          attribs.style = attribs.style.replace(/(^|;)\s*[a-z-]+\s*:/gi, (s) => s.toLowerCase())
        return { tagName, attribs }
      },
    },
    exclusiveFilter: (frame) =>
      frame.tag === 'img' &&
      !/^\/(?:photos|ed_files|uploads\/(?:Images|Support))\/[\w.-]+\.(?:jpg|png|gif)$/i.test(
        frame.attribs.src || '',
      ),
  })
}
export function Rich({ body, className, id }: { body: string; className: string; id?: string }) {
  return body ? (
    <div id={id} className={className} dangerouslySetInnerHTML={{ __html: clean(body) }} />
  ) : null
}
export function Intro({ item }: { item: Section }) {
  return (
    <>
      <h2>{item.title}</h2>
      <p className="muted">{item.subtitle}</p>
      <Rich className="public-page-html" body={item.body} />
    </>
  )
}
export function ProductCard({ card, home = false }: { card: Card; home?: boolean }) {
  const H = home ? 'h3' : 'h2'
  return (
    <article className="product-list-card">
      <H className="product-list-title">{card.name}</H>
      <div className={'product-list-body' + (card.image ? '' : ' no-image')}>
        {card.image && (
          <a
            className="product-list-image"
            href={card.path}
            aria-label={'Подробнее о программе ' + card.name}
          >
            <img src={card.image} alt={card.name} />
          </a>
        )}
        <div className="product-list-copy">
          <Rich className="product-list-html" body={card.summary} />
          <a className="product-more" href={card.path}>
            Подробнее...
          </a>
        </div>
      </div>
    </article>
  )
}
export function NewsEntry({ entry, home = false }: { entry: Article; home?: boolean }) {
  return (
    <article className={home ? 'home-news-card' : 'content-card news-entry'}>
      {home ? (
        <>
          <div className="home-news-meta">
            <time>{entry.date}</time>
          </div>
          <h3>{entry.title}</h3>
        </>
      ) : (
        <>
          <h2>{entry.title}</h2>
          <p className="muted">{entry.date}</p>
        </>
      )}
      {entry.body.map((body, i) => (
        <Rich key={i} body={body} className={home ? 'home-news-html' : 'news-html'} />
      ))}
    </article>
  )
}
