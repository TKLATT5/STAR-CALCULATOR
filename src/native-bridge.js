import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar, Style } from '@capacitor/status-bar';
import { NativePurchases, PURCHASE_TYPE } from '@capgo/native-purchases';

const PRODUCT_ID = 'pro_unlock';

function isAndroid() {
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  } catch (err) {
    return false;
  }
}

function errorInfo(err) {
  if (!err) return { code: '', message: 'Unknown error' };
  return {
    code: String(err.code || err.errorCode || ''),
    message: String(err.message || err.errorMessage || err),
  };
}

async function saveAndShare({ filename, data, encoding }) {
  const safe = String(filename || 'star-calculator.bin').replace(/[^\w.\-]+/g, '_');
  const path = 'exports/' + safe;
  const opts = {
    path,
    data,
    directory: Directory.Data,
    recursive: true,
  };
  if (encoding) opts.encoding = encoding;
  const written = await Filesystem.writeFile(opts);
  let uri = written && written.uri;
  if (!uri || String(uri).indexOf('file:') !== 0) {
    const got = await Filesystem.getUri({ path, directory: Directory.Data });
    uri = got && got.uri;
  }
  if (!uri || String(uri).indexOf('file:') !== 0) {
    return {
      saved: true,
      shared: false,
      uri: uri || '',
      message: 'Saved in app storage, but the share sheet needs a file URI.',
    };
  }
  try {
    await Share.share({
      title: safe,
      files: [uri],
      dialogTitle: 'Save or share ' + safe,
    });
    return { saved: true, shared: true, uri };
  } catch (err) {
    const info = errorInfo(err);
    return {
      saved: true,
      shared: false,
      canceled: /cancel/i.test(info.message),
      uri,
      message: info.message,
    };
  }
}

async function readPurchases() {
  const result = await NativePurchases.getPurchases({ productType: PURCHASE_TYPE.INAPP });
  return (result && result.purchases) || [];
}

window.StarNative = {
  PRODUCT_ID,
  isAndroid,
  saveAndShare,
  async prepare() {
    if (!isAndroid()) return;
    try {
      await NativePurchases.configure({ autoFinishTransactions: true });
    } catch (err) { /* older builds may not implement configure */ }
    try { await StatusBar.setStyle({ style: Style.Dark }); } catch (err) {}
    try { await StatusBar.setBackgroundColor({ color: '#0e1116' }); } catch (err) {}
    try { await StatusBar.setOverlaysWebView({ overlay: false }); } catch (err) {}
    try {
      await App.addListener('backButton', ({ canGoBack }) => {
        const ev = new CustomEvent('star-back', { cancelable: true });
        window.dispatchEvent(ev);
        if (!ev.defaultPrevented) {
          if (canGoBack) window.history.back();
          else App.exitApp();
        }
      });
    } catch (err) {}
  },
  async hideSplash() {
    try { await SplashScreen.hide(); } catch (err) {}
  },
  async billingSupported() {
    const result = await NativePurchases.isBillingSupported();
    return !!(result && result.isBillingSupported);
  },
  async getProduct() {
    const { products } = await NativePurchases.getProducts({
      productIdentifiers: [PRODUCT_ID],
      productType: PURCHASE_TYPE.INAPP,
    });
    return (products && products[0]) || null;
  },
  async purchase() {
    try {
      const transaction = await NativePurchases.purchaseProduct({
        productIdentifier: PRODUCT_ID,
        productType: PURCHASE_TYPE.INAPP,
        isConsumable: false,
        autoAcknowledgePurchases: true,
      });
      return { ok: true, transaction };
    } catch (err) {
      const info = errorInfo(err);
      return { ok: false, code: info.code, message: info.message };
    }
  },
  async restore() {
    await NativePurchases.restorePurchases();
    return readPurchases();
  },
  getPurchases: readPurchases,
  async ensureAck(tx) {
    if (tx && tx.purchaseToken && tx.isAcknowledged === false) {
      await NativePurchases.acknowledgePurchase({ purchaseToken: tx.purchaseToken });
    }
  },
  async listen(cb) {
    return NativePurchases.addListener('transactionUpdated', cb);
  },
};
