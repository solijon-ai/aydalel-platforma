import type { MessageKey } from "@/i18n/messages";

export interface NavItem {
  key: string;
  href: string;
  label: MessageKey;
  /** `nav/icons.tsx` dagi ikonka kaliti */
  icon?: string;
  /** Modul o'chirilgan bo'lsa ko'rinmaydi */
  module?: string;
  /** Kamida bittasi bo'lsa ko'rinadi */
  anyOf?: readonly string[];
  /** Hammasi bo'lishi shart */
  allOf?: readonly string[];
  /** Faqat platforma adminiga (super admin) ko'rinadi */
  platformAdmin?: boolean;
  /** Faqat tarif (obuna) asosida ishlaydigan kompaniyaga menyuda ko'rinadi */
  subscription?: boolean;
}

export interface NavGroup {
  key: string;
  label: MessageKey;
  items: readonly NavItem[];
}
