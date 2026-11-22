/** Розділи картки гекса (SPEC 6.5): що тут, послуги поселення, записи гравців і Майстра. */
export type CardSection = 'here' | 'services' | 'notes';

/** Як відкрити картку гекса з панелі дій: одразу на розділі й, можливо, з крамницею чи наймом. */
export interface CardOpen {
  section?: CardSection;
  service?: 'shop' | 'hire';
}
