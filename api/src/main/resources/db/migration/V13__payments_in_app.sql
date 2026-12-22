-- Payments inside Plannu (Pix, boleto, card through the Asaas API). What is kept about HOW a person pays: the method, and for a
-- card only the brand and the last four digits. Never the card number, the CVV, the expiry or an Asaas card token: Asaas keeps
-- charging the subscription by itself, so the app never needs the card again.
ALTER TABLE subscriptions
    ADD COLUMN payment_method TEXT CHECK (payment_method IN ('PIX', 'BOLETO', 'CREDIT_CARD')),
    ADD COLUMN card_brand TEXT CHECK (length(card_brand) <= 30),
    ADD COLUMN card_last4 TEXT CHECK (card_last4 ~ '^[0-9]{4}$'),
    -- A plan change asked for, valid from the next period on (the current charge keeps the old price).
    ADD COLUMN next_plan TEXT CHECK (next_plan IN ('MONTHLY', 'YEARLY')),
    -- The price before the last plan change: a charge already generated still arrives with it.
    ADD COLUMN previous_charge_cents BIGINT CHECK (previous_charge_cents > 0);
