import React, { useState, useContext } from "react";
import { Link } from "react-router-dom";
import apiClient from "../api/apiClient";
import GeneralContext from "./GeneralContext";

import "./BuyActionWindow.css";

const BuyActionWindow = ({ uid }) => {
  const [stockQuantity, setStockQuantity] = useState(1);
  const [stockPrice, setStockPrice] = useState(0.0);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  const generalContext = useContext(GeneralContext);

  const safeClose = () => {
    if (generalContext && typeof generalContext.closeBuyWindow === "function") {
      generalContext.closeBuyWindow();
    }
  };

  const handleBuyClick = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    setSubmitting(true);
    setErrorMessage("");

    try {
      await apiClient.post("/newOrder", {
        name: uid,
        qty: Number(stockQuantity),
        price: Number(stockPrice),
        mode: "BUY",
      });
      safeClose();
    } catch (err) {
      console.error("Order submission failed:", err);
      setErrorMessage(
        err.response?.data?.error?.message ||
          err.response?.data?.message ||
          "Failed to submit order. Please check connection."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelClick = (e) => {
    if (e && e.preventDefault) e.preventDefault();
    safeClose();
  };

  return (
    <div className="container" id="buy-window" draggable="true">
      <div className="regular-order">
        {errorMessage && (
          <div
            style={{
              padding: "8px 12px",
              marginBottom: "10px",
              backgroundColor: "#FEE2E2",
              color: "#DC2626",
              borderRadius: "4px",
              fontSize: "0.85rem",
            }}
          >
            {errorMessage}
          </div>
        )}
        <div className="inputs">
          <fieldset>
            <legend>Qty.</legend>
            <input
              type="number"
              name="qty"
              id="qty"
              min="1"
              onChange={(e) => setStockQuantity(e.target.value)}
              value={stockQuantity}
            />
          </fieldset>
          <fieldset>
            <legend>Price</legend>
            <input
              type="number"
              name="price"
              id="price"
              step="0.05"
              min="0"
              onChange={(e) => setStockPrice(e.target.value)}
              value={stockPrice}
            />
          </fieldset>
        </div>
      </div>

      <div className="buttons">
        <span>
          Est. Value: ₹
          {(
            (parseFloat(stockQuantity) || 0) * (parseFloat(stockPrice) || 0)
          ).toFixed(2)}
        </span>
        <div>
          <button
            type="button"
            className="btn btn-blue"
            onClick={handleBuyClick}
            disabled={submitting}
            style={{ border: "none", cursor: "pointer" }}
          >
            {submitting ? "Submitting..." : "Buy"}
          </button>
          <button
            type="button"
            className="btn btn-grey"
            onClick={handleCancelClick}
            style={{ border: "none", cursor: "pointer", marginLeft: "6px" }}
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
};

export default BuyActionWindow;
