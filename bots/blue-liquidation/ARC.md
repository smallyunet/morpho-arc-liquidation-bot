# Morpho Blue on Arc

The Arc instance monitors the cirBTC collateral and USDC debt market with an 86% LLTV.
It uses ordinary Arc transactions and the upstream Morpho callback swap flow.

| Item                   | Value                                                                |
| ---------------------- | -------------------------------------------------------------------- |
| Arc mainnet chain ID   | `5042`                                                               |
| Public RPC             | `https://rpc.mainnet.arc.io`                                         |
| Morpho Blue            | `0x34CD04070dD72b14E241112F6d83812Df5Af7fCD`                         |
| Market ID              | `0xc2db905f174e5defcce01d321b09f15f78856a36a21b90cc7e1abbc29225815d` |
| Deterministic Executor | `0x844124693a429CB9eD04472a23d6aEBFd1395dFe`                         |

Arc uses USDC for gas. The bot converts its native 18-decimal gas spend cap to six-decimal
USDC and adds it and `ARC_MIN_PROFIT_USDC` to the quote floor. The floor uses the repay
computed from the observed block. Simulation checks the assembled transaction against fresh
chain state. Actual proceeds can still vary with a change in repay, execution price or gas.

## Read-only preflight

Use Node 24.22.3 and Bun 1.4.4. From the repository root run the following.

```sh
HUSKY=0 bun install --frozen-lockfile
bun run --filter @morpho-org/blue-liquidation probe:arc
```

The probe checks chain ID and contract code, reads the 86% market through Multicall3,
loads a historical borrower through the deployless lens, and obtains a current keyless
LI.FI quote for 0.01 cirBTC. It also reports whether the Executor already has code
on Arc and simulates the factory call if it is missing. It needs no signer or Morpho API key. Override `RPC_URL` to use another
provider. For current state use `ARC_PROBE_BLOCK=latest` and set
`ARC_PROBE_BORROWER` to a borrower in this market.

## Run the bot

Copy `arc.env.example` to `.env` inside `bots/blue-liquidation`. From the
repository root run the following after filling the settings.

```sh
bun run --filter @repo/contracts build
bun run --filter @morpho-org/blue-liquidation build
cd bots/blue-liquidation
node --env-file=.env dist/src/index.js
```

- Supply a Morpho partner `MORPHO_API_KEY` for borrower discovery. The indexed response
  discovers candidates and the Arc lens verifies liquidation eligibility. LI.FI can quote without a key.
- Set a dedicated `LIQUIDATOR_PRIVATE_KEY` and a real `BUILD_REVISION`. The hot wallet needs
  Arc USDC for Gas when broadcasting. The callback swap can fund repayment in the same
  transaction.
- If the probe reports no Executor code, deploy the reviewed upstream Executor once using
  an Arc deployment wallet with USDC. The deploy script uses the deterministic factory.
  Run it explicitly with `RPC_URL` and `DEPLOYER_PRIVATE_KEY` set in the operator
  environment. Check that the RPC returns chain ID 5042 before running
  `bun run --filter @repo/contracts deploy:executor`.
- Retain `KERNEL_STATE_DIR` on persistent storage and operate one active process per signer.
  Use `KERNEL_ENROLLMENT=enrolling` when first initializing a ledger and `enrolled` on restart.
  With the example's simulation setting, the ledger and journals live in its `simulation` subdirectory.
- `ARC_BROADCAST=false` is the default. Successful simulations emit `simulate.ok`.
  The simulation runtime denies kernel transaction signing and sends, including recovery.
  Set `ARC_BROADCAST=true` only when ready to use a funded wallet and a broadcasting RPC.
  This mode handles regular clearable positions. The Arc Atlas auction and solver are outside
  this runtime's scope.

Keep wallet keys and API tokens in the deployment environment. Use the example fee ceiling
as a trial setting and check the provider's current fees and rate limits before adjusting it.
