/** A tax rate and the name that an Operator sees in the admin. */
export type TaxRegime = {
  readonly name: string;
  readonly code: string;
  /** Percent, the way Medusa stores a tax rate. */
  readonly rate: number;
};

/** A regime that applies to selected Provinces rather than to the whole country. */
export type ProvinceTaxRegime<ProvinceCode extends string> = TaxRegime & {
  readonly provinces: ReadonlyArray<ProvinceCode>;
};

export type ServiceZone<ProvinceCode extends string> = {
  readonly name: string;
  readonly provinces: ReadonlyArray<ProvinceCode>;
  readonly shipping: ShippingOption;
};

/** One way to receive an Order. */
export type ShippingOption = {
  /** What a Shopper reads. */
  readonly name: string;
  /** What a Shopper pays, with the tax of the zone inside. */
  readonly price: number;
  /** Free from this amount of Products, with tax. */
  readonly freeFrom?: number;
};

export type TerritoryDeclaration<
  Country extends string,
  ProvinceCode extends `${NoInfer<Country>}-${string}`,
> = {
  readonly country: Country;
  readonly currency: string;
  readonly regionName: string;
  readonly stockLocationName: string;
  /** Applies at country level. */
  readonly defaultRegime: TaxRegime;
  /** One Tax Region per selected Province. */
  readonly provinceRegimes: ReadonlyArray<ProvinceTaxRegime<ProvinceCode>>;
  readonly serviceZones: ReadonlyArray<ServiceZone<ProvinceCode>>;
  /** Who can collect an Order in the shop. */
  readonly pickupZone?: ServiceZone<ProvinceCode>;
};
