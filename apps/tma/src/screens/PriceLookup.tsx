import { useState } from "react";
import type { Product } from "../api/types";
import { useAuth } from "../auth/AuthProvider";
import { ProductSearch, useAttributesText } from "../components/catalog";
import { Screen } from "../components/nav";
import { Button } from "../components/ui";
import { useI18n } from "../i18n";
import { ProductOffer } from "./deal/sheets";

/** Narx va qoldiqni tez ko'rish (mijoz telefonda turganida). */
export default function PriceLookup() {
  const { t, pick } = useI18n();
  const { can, hasModule } = useAuth();
  const withStock = hasModule("warehouse") && can("stock.read");
  const [product, setProduct] = useState<Product | null>(null);
  const attrs = useAttributesText();
  return (
    <Screen
      title={product ? pick(product.name) || product.sku || "" : t("more.prices")}
      back="/more"
    >
      {product ? (
        <>
          <p className="muted small pad">
            {[product.sku, attrs(product)].filter(Boolean).join(" · ")}
          </p>
          <ProductOffer productId={product.id} unitCode={product.unit_code} withStock={withStock} />
          <Button variant="secondary" onClick={() => setProduct(null)}>
            {t("common.back")}
          </Button>
        </>
      ) : (
        <ProductSearch withStock={withStock} onPick={setProduct} />
      )}
    </Screen>
  );
}
