"""Verify only the caller's published display snapshot against PostCampus."""

from dataclasses import dataclass

import httpx
from eth_abi import decode, encode
from eth_abi.exceptions import DecodingError
from eth_utils import function_signature_to_4byte_selector
from fastapi import HTTPException

from app.config import settings

_PLAYER = ["uint256"] * 6 + ["uint8"] * 3 + ["bool"]
_SELECTOR = function_signature_to_4byte_selector("getPlayer(address)")


@dataclass(frozen=True)
class BuildingRecord:
    main_level: int
    library_level: int
    badges: int
    contributed: str
    block_number: int


def _rpc(client: httpx.Client, method: str, params: list) -> str:
    response = client.post(
        settings.game_rpc_url,
        json={"jsonrpc": "2.0", "id": 1, "method": method, "params": params},
    )
    response.raise_for_status()
    body = response.json()
    if not isinstance(body, dict) or body.get("id") != 1 or "error" in body:
        raise ValueError("Invalid RPC envelope")
    value = body.get("result")
    if not isinstance(value, str) or not value.startswith("0x"):
        raise ValueError("Invalid result")
    return value


def read_buildings(address: str) -> BuildingRecord:
    data = "0x" + (_SELECTOR + encode(["address"], [address])).hex()
    try:
        with httpx.Client(timeout=5.0) as client:
            if int(_rpc(client, "eth_chainId", []), 16) != settings.game_chain_id:
                raise ValueError("Wrong chain")
            block = _rpc(client, "eth_blockNumber", [])
            raw = _rpc(
                client,
                "eth_call",
                [
                    {"to": settings.game_contract_address, "data": data},
                    block,
                ],
            )
        if len(raw) != 2 + 64 * len(_PLAYER):
            raise ValueError("Invalid player record")
        *_, contributed, main, library, badges, joined = decode(_PLAYER, bytes.fromhex(raw[2:]))
        if not joined:
            raise HTTPException(409, "请先领取共建者通行证，再开放校园。")
        if not (1 <= main <= 5 and 1 <= library <= 5 and 0 <= int(block, 16) < 2**63):
            raise ValueError("Invalid campus state")
        return BuildingRecord(main, library, badges, f"{contributed:078d}", int(block, 16))
    except (httpx.HTTPError, ValueError, DecodingError) as exc:
        raise HTTPException(503, "暂时无法核对链上进度，名片未更新，请稍后再试。") from exc
