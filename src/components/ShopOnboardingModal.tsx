import React, { useState } from 'react';
import { CheckCircle2, Languages, LogOut, MapPin, Phone, Store, User } from 'lucide-react';
import type { Lang, ShopAccount } from '../types/print';
import type { Translations } from '../utils/i18n';
import { refreshShopAccount, signOutUser, updateShopProfile } from '../utils/firebase';
import { BLUEPRINT_LIMITS } from '../utils/validation';

interface ShopOnboardingModalProps {
  shop: ShopAccount;
  lang: Lang;
  onChangeLang: (lang: Lang) => void;
  t: Translations;
  onCompleted: (updatedShop: ShopAccount) => void;
}

export const ShopOnboardingModal: React.FC<ShopOnboardingModalProps> = ({
  shop,
  lang,
  onChangeLang,
  t,
  onCompleted,
}) => {
  const [ownerName, setOwnerName] = useState(
    shop.ownerName || shop.displayName || ''
  );
  const [shopName, setShopName] = useState(shop.shopName || '');
  const [phone, setPhone] = useState(shop.phone || '');
  const [address, setAddress] = useState(shop.address || '');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const cleanOwner = ownerName.trim();
    const cleanShop = shopName.trim();
    const cleanPhone = phone.trim();
    const cleanAddr = address.trim();

    if (
      cleanOwner.length < 2 ||
      cleanShop.length < 2 ||
      cleanPhone.replace(/\D/g, '').length < 7 ||
      cleanAddr.length < 5
    ) {
      setErrorMsg(t.onboardErrorRequired);
      return;
    }

    setSaving(true);
    try {
      await updateShopProfile(shop.uid, {
        ownerName: cleanOwner,
        shopName: cleanShop,
        phone: cleanPhone,
        address: cleanAddr,
        displayName: cleanOwner,
        profileCompleted: true,
      });
      const updated = await refreshShopAccount(shop.uid);
      if (updated) {
        onCompleted(updated);
      } else {
        onCompleted({
          ...shop,
          ownerName: cleanOwner,
          shopName: cleanShop,
          phone: cleanPhone,
          address: cleanAddr,
          displayName: cleanOwner,
          profileCompleted: true,
        });
      }
    } catch {
      setErrorMsg('Unable to save shop details right now. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F5F6F8] text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-[960px] items-center justify-between px-6 py-4">
          <span className="text-lg font-bold tracking-tight text-slate-900">
            {t.brand}
          </span>
          <div className="flex items-center gap-2">
            <div className="flex items-center rounded-lg bg-slate-100 p-1">
              <Languages className="ml-1.5 mr-1 h-3.5 w-3.5 text-slate-500" />
              <button
                type="button"
                onClick={() => onChangeLang('en')}
                className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                  lang === 'en'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                English
              </button>
              <button
                type="button"
                onClick={() => onChangeLang('ta')}
                className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                  lang === 'ta'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                தமிழ்
              </button>
            </div>
            <button
              type="button"
              onClick={() => void signOutUser()}
              className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>{t.authSignOutBtn}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-[620px] flex-1 items-center justify-center px-6 py-10">
        <div className="w-full rounded-2xl border border-slate-200 bg-white p-7 shadow-sm sm:p-8">
          <p className="text-xs font-bold uppercase tracking-wider text-blue-700">
            {shop.email}
          </p>
          <h1 className="mt-1.5 text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
            {t.onboardTitle}
          </h1>
          <p className="mt-2 text-xs leading-relaxed text-slate-600">
            {t.onboardSubtitle}
          </p>

          {errorMsg && (
            <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800">
              {errorMsg}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                  <User className="h-3.5 w-3.5 text-blue-700" />
                  <span>{t.onboardOwnerNameLabel} *</span>
                </label>
                <input
                  type="text"
                  required
                  value={ownerName}
                  maxLength={BLUEPRINT_LIMITS.ownerNameMax}
                  onChange={(e) => setOwnerName(e.target.value)}
                  placeholder={t.onboardOwnerNamePlaceholder}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                  <Phone className="h-3.5 w-3.5 text-blue-700" />
                  <span>{t.onboardPhoneLabel} *</span>
                </label>
                <input
                  type="tel"
                  required
                  value={phone}
                  maxLength={BLUEPRINT_LIMITS.phoneMax}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder={t.onboardPhonePlaceholder}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 font-mono-tabular text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                <Store className="h-3.5 w-3.5 text-blue-700" />
                <span>{t.onboardShopNameLabel} *</span>
              </label>
              <input
                type="text"
                required
                value={shopName}
                maxLength={BLUEPRINT_LIMITS.shopNameMax}
                onChange={(e) => setShopName(e.target.value)}
                placeholder={t.onboardShopNamePlaceholder}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                <MapPin className="h-3.5 w-3.5 text-blue-700" />
                <span>{t.onboardAddressLabel} *</span>
              </label>
              <textarea
                rows={3}
                required
                value={address}
                maxLength={BLUEPRINT_LIMITS.addressMax}
                onChange={(e) => setAddress(e.target.value)}
                placeholder={t.onboardAddressPlaceholder}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={saving}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-blue-800 disabled:opacity-60"
            >
              <CheckCircle2 className="h-4 w-4" />
              <span>{saving ? '...' : t.onboardSaveContinueBtn}</span>
            </button>
          </form>
        </div>
      </main>
    </div>
  );
};
