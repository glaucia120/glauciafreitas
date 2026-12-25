import { ExternalLink, Headphones, ShoppingBag } from 'lucide-react';
import type { Book, BookPurchaseLink } from '../../shared/types.ts';
import { isSafeExternalUrl, isSafeImageUrl } from '../../shared/types.ts';

interface BookPurchaseButtonsProps {
  book: Book;
}

const DEFAULT_PLATFORM_IMAGES: Partial<Record<BookPurchaseLink['platform'], string>> = {
  amazon: 'https://ik.imagekit.io/l1iymticx/Glaucia/amazon-kindle-ebook.png',
  google_play: 'https://ik.imagekit.io/l1iymticx/Glaucia/google_play_ebook.png',
  audible: 'https://ik.imagekit.io/l1iymticx/Glaucia/amazon_audible_audiolibro2.png',
};

/**
 * Resolves valid, safe purchase links for any book, combining the new
 * structured purchase_links array with legacy amazon_url/google_play_url
 * fields only when purchase_links is empty or undefined.
 */
export function resolveBookPurchaseLinks(book: Book): BookPurchaseLink[] {
  const structured = (book.purchase_links || []).filter(
    (link) => link && isSafeExternalUrl(link.url)
  );
  if (structured.length > 0) {
    return structured;
  }

  const fallback: BookPurchaseLink[] = [];
  if (isSafeExternalUrl(book.amazon_url)) {
    fallback.push({
      id: `${book.id}-amazon-legacy`,
      platform: 'amazon',
      platform_label: 'Amazon',
      format: 'Ver na loja',
      url: book.amazon_url,
      image_url: DEFAULT_PLATFORM_IMAGES.amazon,
    });
  }
  if (isSafeExternalUrl(book.google_play_url)) {
    fallback.push({
      id: `${book.id}-google-play-legacy`,
      platform: 'google_play',
      platform_label: 'Google Play Books',
      format: 'Ver na loja',
      url: book.google_play_url,
      image_url: DEFAULT_PLATFORM_IMAGES.google_play,
    });
  }
  return fallback;
}

export function BookPurchaseButtons({ book }: BookPurchaseButtonsProps) {
  const links = resolveBookPurchaseLinks(book);

  if (links.length === 0) {
    return null;
  }

  // Group links by explicit group name (or platform_label) while preserving original order
  const groups: Array<{
    key: string;
    label: string;
    items: BookPurchaseLink[];
  }> = [];

  for (const link of links) {
    const label = link.group || link.platform_label;
    let group = groups.find((g) => g.key === label);
    if (!group) {
      group = {
        key: label,
        label,
        items: [],
      };
      groups.push(group);
    }
    group.items.push(link);
  }

  return (
    <div className="bg-[#FFF9EF] border border-[#E0CCE3] rounded-[6px] p-6 sm:p-8">
      <h2 className="font-serif text-xl sm:text-2xl font-medium text-[#54205F]">
        Onde adquirir este livro
      </h2>
      <p className="mt-1.5 font-sans text-sm text-[#5E5C63]">
        Escolha a loja e o formato de sua preferência.
      </p>

      <div className="mt-6 space-y-6">
        {groups.map((group) => (
          <div key={group.key}>
            <h3 className="font-sans text-xs font-semibold uppercase tracking-[0.08em] text-[#557A19] mb-3">
              {group.label}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {group.items.map((link) => {
                const imgSrc =
                  link.image_url && isSafeImageUrl(link.image_url) ? link.image_url : '';
                return (
                  <a
                    key={link.id}
                    href={link.url}
                    target="_blank"
                    rel="nofollow noopener noreferrer"
                    aria-label={`${link.platform_label} — ${link.format} (abre em nova aba)`}
                    className="group flex items-center gap-3.5 rounded-[6px] bg-[#FFFFFF] border border-[#E0CCE3] p-3 hover:border-[#54205F] hover:shadow-[0_6px_20px_rgba(84,32,95,0.08)] transition-all duration-200 focus-visible:outline-2 focus-visible:outline-[#54205F]"
                  >
                    <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-[4px] bg-[#FFFFFF] border border-[#F0E2F1] overflow-hidden shrink-0 flex items-center justify-center">
                      {imgSrc ? (
                        <img
                          src={imgSrc}
                          alt={`${link.platform_label} — ${link.format}`}
                          className="w-full h-full object-contain"
                          loading="lazy"
                        />
                      ) : link.platform === 'ubook' || link.platform === 'audible' ? (
                        <div className="w-full h-full bg-[#F0E2F1] flex items-center justify-center">
                          <Headphones
                            className="w-7 h-7 text-[#54205F]"
                            aria-hidden="true"
                          />
                        </div>
                      ) : (
                        <div className="w-full h-full bg-[#F0E2F1] flex items-center justify-center">
                          <ShoppingBag
                            className="w-7 h-7 text-[#54205F]"
                            aria-hidden="true"
                          />
                        </div>
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <span className="block font-sans text-xs font-medium text-[#5E5C63] truncate">
                        {link.platform_label}
                      </span>
                      <span className="block font-serif text-[17px] leading-snug font-medium text-[#54205F] group-hover:text-[#41174A] transition-colors">
                        {link.format}
                      </span>
                    </div>

                    <ExternalLink
                      className="w-4 h-4 text-[#78A928] group-hover:text-[#54205F] shrink-0 transition-colors"
                      aria-hidden="true"
                    />
                  </a>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
