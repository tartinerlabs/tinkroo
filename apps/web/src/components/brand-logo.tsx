import brand from "@tinkroo/brand";
import Image from "next/image";
import logo from "../../../../packages/brand/assets/logo/primary.svg";
import reverse from "../../../../packages/brand/assets/logo/reverse.svg";
import symbol from "../../../../packages/brand/assets/symbol/orange.svg";

export function BrandLogo({ compact = false }: { compact?: boolean }) {
  if (compact)
    return (
      <Image src={symbol} alt={brand.name} className="size-6" unoptimized />
    );
  // BRAND.md: the reverse logo (white "tink") on dark backgrounds.
  return (
    <>
      <Image
        src={logo}
        alt={brand.name}
        className="h-auto w-28 sm:w-32 dark:hidden"
        unoptimized
      />
      <Image
        src={reverse}
        alt={brand.name}
        className="hidden h-auto w-28 sm:w-32 dark:block"
        unoptimized
      />
    </>
  );
}
