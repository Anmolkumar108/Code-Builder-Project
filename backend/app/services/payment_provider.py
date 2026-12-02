from abc import ABC, abstractmethod
import hashlib
import hmac
import os
import uuid
from typing import Dict


class PaymentProviderBase(ABC):
    """Abstraction layer for bank / RBI-licensed payment aggregator integrations."""

    provider_name: str
    is_simulated: bool

    @abstractmethod
    def create_collection_order(
        self,
        pool_order_id: str,
        amount_inr: float,
        idempotency_key: str,
    ) -> Dict[str, str]:
        pass

    @abstractmethod
    def verify_webhook_signature(self, payload_str: str, signature: str) -> bool:
        pass

    @abstractmethod
    def initiate_farmer_payout(
        self,
        settlement_id: str,
        farmer_id: str,
        net_amount_inr: float,
        idempotency_key: str,
    ) -> Dict[str, str]:
        pass

    @abstractmethod
    def initiate_refund(
        self,
        provider_payment_ref: str,
        amount_inr: float,
        idempotency_key: str,
    ) -> Dict[str, str]:
        pass


class SandboxMockPaymentProvider(PaymentProviderBase):
    """Clearly labelled sandbox/mock payment provider for development & hackathon demo.

    NOTE: Does NOT move real money or provide real RBI/bank escrow custody.
    """

    provider_name = "sandbox_pg"
    is_simulated = True

    def __init__(self) -> None:
        self._webhook_secret = os.getenv("PAYMENT_WEBHOOK_SECRET", "kisansetu-sandbox-webhook-secret")

    def sign_webhook_payload(self, payload_str: str) -> str:
        return hmac.new(
            self._webhook_secret.encode("utf-8"),
            payload_str.encode("utf-8"),
            hashlib.sha256,
        ).hexdigest()

    def create_collection_order(
        self,
        pool_order_id: str,
        amount_inr: float,
        idempotency_key: str,
    ) -> Dict[str, str]:
        return {
            "provider_order_ref": f"sbx_ord_{uuid.uuid4().hex[:12]}",
            "status": "initiated",
            "mode": "SANDBOX_SIMULATED",
        }

    def verify_webhook_signature(self, payload_str: str, signature: str) -> bool:
        expected = self.sign_webhook_payload(payload_str)
        return hmac.compare_digest(expected, signature.strip())

    def initiate_farmer_payout(
        self,
        settlement_id: str,
        farmer_id: str,
        net_amount_inr: float,
        idempotency_key: str,
    ) -> Dict[str, str]:
        return {
            "payout_reference": f"sbx_pay_{uuid.uuid4().hex[:12]}",
            "status": "paid",
            "mode": "SANDBOX_SIMULATED",
        }

    def initiate_refund(
        self,
        provider_payment_ref: str,
        amount_inr: float,
        idempotency_key: str,
    ) -> Dict[str, str]:
        return {
            "refund_reference": f"sbx_ref_{uuid.uuid4().hex[:12]}",
            "status": "refunded",
            "mode": "SANDBOX_SIMULATED",
        }


def get_payment_provider(provider_name: str = "sandbox_pg") -> PaymentProviderBase:
    """Resolve configured payment provider (defaults to SandboxMockPaymentProvider)."""
    # Real licensed marketplace aggregators (e.g., Razorpay Route / Cashfree Easy Split)
    # plug in here once live merchant credentials and nodal/escrow agreements exist.
    return SandboxMockPaymentProvider()
