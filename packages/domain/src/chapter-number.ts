export type CanonicalNumber = Readonly<{
  label: string;
  sortValue: string;
}>;

export type NumberParseFailure = Readonly<{
  reason: "EMPTY" | "FORMAT" | "OUT_OF_RANGE" | "NON_POSITIVE";
}>;

export type NumberParseResult =
  | Readonly<{ success: true; value: CanonicalNumber }>
  | Readonly<{ success: false; error: NumberParseFailure }>;

type NumberLimits = Readonly<{
  maxIntegerDigits: number;
  maxFractionDigits: number;
  positiveOnly?: boolean;
  preserveFractionalTrailingZeros?: boolean;
}>;

function parseDecimalLabel(
  input: string,
  limits: NumberLimits,
): NumberParseResult {
  const value = input.trim();
  if (!value) return { success: false, error: { reason: "EMPTY" } };
  if (!/^\d+(?:\.\d+)?$/.test(value)) {
    return { success: false, error: { reason: "FORMAT" } };
  }

  const [rawInteger = "", rawFraction] = value.split(".");
  const integer = rawInteger.replace(/^0+(?=\d)/, "");

  if (
    integer.length > limits.maxIntegerDigits ||
    (rawFraction?.length ?? 0) > limits.maxFractionDigits
  ) {
    return { success: false, error: { reason: "OUT_OF_RANGE" } };
  }

  let fraction = rawFraction;
  if (fraction && limits.preserveFractionalTrailingZeros === false) {
    fraction = fraction.replace(/0+$/, "");
  }

  const label = fraction ? `${integer}.${fraction}` : integer;
  if (limits.positiveOnly && /^0(?:\.0+)?$/.test(label)) {
    return { success: false, error: { reason: "NON_POSITIVE" } };
  }

  return { success: true, value: { label, sortValue: label } };
}

export function parseChapterNumberLabel(input: string): NumberParseResult {
  return parseDecimalLabel(input, {
    maxFractionDigits: 3,
    maxIntegerDigits: 9,
    preserveFractionalTrailingZeros: true,
  });
}

export function parseVolumeLabel(input: string): NumberParseResult {
  return parseDecimalLabel(input, {
    maxFractionDigits: 2,
    maxIntegerDigits: 6,
    positiveOnly: true,
    preserveFractionalTrailingZeros: false,
  });
}

export function compareDecimalLabels(left: string, right: string): number {
  const [leftInteger = "", leftFraction = ""] = left.split(".");
  const [rightInteger = "", rightFraction = ""] = right.split(".");

  if (leftInteger.length !== rightInteger.length) {
    return leftInteger.length - rightInteger.length;
  }
  if (leftInteger !== rightInteger) return leftInteger < rightInteger ? -1 : 1;

  const fractionLength = Math.max(leftFraction.length, rightFraction.length);
  const paddedLeft = leftFraction.padEnd(fractionLength, "0");
  const paddedRight = rightFraction.padEnd(fractionLength, "0");
  if (paddedLeft !== paddedRight) return paddedLeft < paddedRight ? -1 : 1;

  // Deux libellés peuvent avoir la même valeur de tri (12.1 / 12.10) tout en
  // restant des identités distinctes. Le plus court vient en premier.
  if (left.length !== right.length) return left.length - right.length;
  return left < right ? -1 : left > right ? 1 : 0;
}
