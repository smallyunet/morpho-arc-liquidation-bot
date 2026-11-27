import { arc } from 'viem/chains'

export { arc }

export const ARC_MORPHO = '0x34CD04070dD72b14E241112F6d83812Df5Af7fCD'
export const ARC_CIRBTC_USDC_MARKET =
  '0xc2db905f174e5defcce01d321b09f15f78856a36a21b90cc7e1abbc29225815d'

/** Convert the worst-case native gas cost (18 decimals) to loan-token USDC (6 decimals). */
export const arcGasReserve = (maxSpendWei: bigint): bigint => {
  const nativeUnitsPerMicroUsdc = 10n ** 12n
  return (maxSpendWei + nativeUnitsPerMicroUsdc - 1n) / nativeUnitsPerMicroUsdc
}
