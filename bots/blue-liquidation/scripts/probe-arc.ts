import { Executor } from '@repo/contracts'
import { assertContractDeployed, createDeploylessClient } from '@repo/kit'
import { createRateLimitedClient, quoteLifi } from '@repo/swaps'
import { lensKey } from '@repo/utils'
import { formatUnits, getAddress, isAddress } from 'viem'
import { call, getBlock, getChainId, getCode } from 'viem/actions'

import { ARC_CIRBTC_USDC_MARKET, ARC_MORPHO, arc } from '../src/arc'
import { marketId } from '../src/market'
import { readBlueLiquidationLens } from '../src/state/lens.sol'
import { multicallIdToMarketParams } from '../src/state/market-params'

// Borrower and previous block of the November 21, 2026 reference liquidation.
const DEFAULT_BORROWER = '0xBb76aC041a2D1e58395a684B4E3E013481Ae7198'
const DEFAULT_BLOCK = '32329769'

async function main() {
  const rpcUrl = process.env.RPC_URL || arc.rpcUrls.default.http[0]
  const client = createDeploylessClient({ chain: arc, rpcUrl })
  if ((await getChainId(client)) !== arc.id) throw new Error('RPC_URL is not Arc mainnet')

  const { address: executor, factory, factoryData } = Executor.with()
  await assertContractDeployed(client, ARC_MORPHO, 'Morpho Blue')
  await assertContractDeployed(client, factory, 'CREATE2 factory')
  const executorDeployed = Boolean(await getCode(client, { address: executor }))
  if (!executorDeployed) {
    const { data } = await call(client, { to: factory, data: factoryData })
    if (data?.toLowerCase() !== executor.toLowerCase()) {
      throw new Error('Arc CREATE2 simulation did not return the selected Executor address')
    }
  }
  const params = (
    await multicallIdToMarketParams(client, ARC_MORPHO)([ARC_CIRBTC_USDC_MARKET])
  ).get(ARC_CIRBTC_USDC_MARKET)
  if (!params || marketId(params) !== ARC_CIRBTC_USDC_MARKET) {
    throw new Error('The configured Arc market did not resolve to its expected ID')
  }

  const borrowerInput = process.env.ARC_PROBE_BORROWER || DEFAULT_BORROWER
  const blockInput = process.env.ARC_PROBE_BLOCK || DEFAULT_BLOCK
  if (!isAddress(borrowerInput)) throw new Error('ARC_PROBE_BORROWER must be an address')
  if (blockInput !== 'latest' && !/^\d+$/.test(blockInput)) {
    throw new Error('ARC_PROBE_BLOCK must be a decimal block number or latest')
  }
  const borrower = getAddress(borrowerInput)
  const block = await getBlock(
    client,
    blockInput === 'latest' ? { blockTag: 'latest' } : { blockNumber: BigInt(blockInput) }
  )
  const readings = await readBlueLiquidationLens(
    client,
    ARC_MORPHO,
    [{ borrower, params }],
    block.hash
  )
  const position = readings.get(lensKey(ARC_CIRBTC_USDC_MARKET, borrower))
  if (!position?.valid) throw new Error('Arc lens did not return a valid position')

  console.log({
    chainId: arc.id,
    market: ARC_CIRBTC_USDC_MARKET,
    loanToken: params.loanToken,
    collateralToken: params.collateralToken,
    block: block.number.toString(),
    borrower,
    hasDebt: position.hasDebt,
    healthy: position.healthy,
    collateralCirBtc: formatUnits(position.collateral, 8),
    executor,
    executorDeployed,
    create2Simulation: executorDeployed ? 'already_deployed' : 'ok',
    factory
  })

  // Ask for a current small firm quote against the same recipient the runtime uses.
  const http = createRateLimitedClient({
    apiKeys: {},
    rps: 1,
    burst: 1,
    maxRetries: 1,
    timeoutMs: 5_000
  })
  const quote = await quoteLifi(
    http,
    {},
    {
      chainId: arc.id,
      tokenIn: params.collateralToken,
      tokenOut: params.loanToken,
      amountIn: 1_000_000n,
      slippageBps: 50,
      executor,
      referenceAmountOut: 0n,
      minAcceptableAmountOut: 0n
    }
  )
  if (quote.expectedAmountOut <= 0n || quote.amountOutMinimum <= 0n) {
    throw new Error('LI.FI did not return positive output and minimum')
  }
  await assertContractDeployed(client, quote.target, 'LI.FI quote target')
  console.log({
    quoteCirBtc: '0.01',
    expectedUsdc: formatUnits(quote.expectedAmountOut, 6),
    minimumUsdc: formatUnits(quote.amountOutMinimum, 6),
    quoteTarget: quote.target
  })
}

main().catch(error => {
  console.error(error instanceof Error ? error.message : String(error))
  process.exitCode = 1
})
