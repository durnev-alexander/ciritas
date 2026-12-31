document.addEventListener('DOMContentLoaded',()=>{
  document.documentElement.classList.add('js');
  const buttons=[...document.querySelectorAll('[data-theme-value]')];
  const applyTheme=(theme)=>{
    const value=theme==='dark'?'dark':'light';
    document.documentElement.dataset.theme=value;
    try{localStorage.setItem('ciritas_theme',value)}catch(e){}
    buttons.forEach(button=>{
      const active=button.dataset.themeValue===value;
      button.classList.toggle('active',active);
      button.setAttribute('aria-pressed',active?'true':'false');
    });
  };
  applyTheme(document.documentElement.dataset.theme||'light');
  buttons.forEach(button=>button.addEventListener('click',()=>applyTheme(button.dataset.themeValue)));

  const liveSearchForm=document.querySelector('form[data-live-search]');
  const liveSearchResults=document.querySelector('[data-live-search-results]');
  if(liveSearchForm&&liveSearchResults){
    const searchInput=liveSearchForm.querySelector('input[name="q"]');
    let searchTimer=0;
    let searchController=null;
    const updateSearch=async()=>{
      const url=new URL(window.location.href);
      const query=(searchInput&&searchInput.value||'').trim();
      if(query)url.searchParams.set('q',query);else url.searchParams.delete('q');
      if(searchController)searchController.abort();
      searchController=new AbortController();
      try{
        const response=await fetch(url.toString(),{credentials:'same-origin',signal:searchController.signal,headers:{'X-Requested-With':'live-search'}});
        if(!response.ok)throw new Error('search');
        const html=await response.text();
        const doc=new DOMParser().parseFromString(html,'text/html');
        const next=doc.querySelector('[data-live-search-results]');
        if(!next)throw new Error('search-results');
        liveSearchResults.replaceChildren(...[...next.childNodes].map(node=>node.cloneNode(true)));
        window.history.replaceState({},'',url.pathname+url.search+url.hash);
      }catch(error){
        if(error&&error.name==='AbortError')return;
      }
    };
    liveSearchForm.addEventListener('submit',event=>{event.preventDefault();clearTimeout(searchTimer);updateSearch();});
    if(searchInput){
      searchInput.addEventListener('input',()=>{
        clearTimeout(searchTimer);
        searchTimer=setTimeout(updateSearch,250);
      });
    }
  }

  const orderForm=document.querySelector('form.order-form');
  const orderSummary=document.querySelector('[data-order-base]');
  if(orderForm && orderSummary){
    // Preview in kopecks. PHP calculates the actual order total independently.
    const updateOrderTotal=()=>{
      let total=Number(orderSummary.dataset.orderBase);
      orderSummary.querySelectorAll('[data-order-fee]').forEach(row=>{
        const control=orderForm.elements.namedItem(row.dataset.field);
        row.hidden=!control || control.value!==row.dataset.value;
        if(!row.hidden) total+=Number(row.dataset.orderFee);
      });
      orderSummary.querySelector('[data-order-total]').textContent=
        (total/100).toLocaleString('ru-RU',{minimumFractionDigits:total%100?2:0,maximumFractionDigits:2})+' ₽';
    };
    orderForm.addEventListener('change',updateOrderTotal);
    window.addEventListener('pageshow',updateOrderTotal);
    updateOrderTotal();
  }

  const licenseForms=[...document.querySelectorAll('form.inline-form[action="cart.php"]')].filter(form=>form.querySelector('input[name="action"][value="add"]')&&form.querySelector('input[name="price_id"]'));
  const cartSummary=document.querySelector('[data-cart-summary]');
  const setCartCsrf=value=>{
    if(!value)return;
    // Checkout and support have their own form tokens.
    document.querySelectorAll('form[action="cart.php"] input[name="_csrf"], form.cart-qty-control input[name="_csrf"]')
      .forEach(input=>{input.value=value;});
  };
  const trashIcon='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M7 7l1 13h8l1-13M10 11v5M14 11v5"/></svg>';
  const syncCatalogQtyButton=form=>{
    const control=form.querySelector('[data-catalog-qty]');
    if(!control)return;
    const minus=control.querySelector('[data-qty-minus]');
    const input=control.querySelector('input[name="amount"]');
    if(!minus||!input)return;
    const amount=parseInt(input.value||'1',10)||1;
    if(amount<=1){
      minus.classList.add('cart-qty-remove-btn');
      minus.innerHTML=trashIcon;
      minus.title='Удалить из корзины';
      minus.setAttribute('aria-label','Удалить из корзины');
      minus.disabled=!form.dataset.cartItemId;
    }else{
      minus.classList.remove('cart-qty-remove-btn');
      minus.textContent='−';
      minus.title='Уменьшить количество';
      minus.setAttribute('aria-label','Уменьшить количество');
      minus.disabled=false;
    }
  };
  const updateCartCount=state=>{
    const badge=document.querySelector('[data-cart-count]');
    if(!badge)return;
    const count=Object.values(state.items||{}).reduce((sum,item)=>sum+Math.max(0,Number(item.amount)||0),0);
    badge.textContent=count>0?String(count):'';
    badge.hidden=count===0;
  };
  const applyState=state=>{
    updateCartCount(state);
    setCartCsrf(state.csrf||'');
    licenseForms.forEach(form=>{
      const priceId=String(parseInt(form.querySelector('input[name="price_id"]').value||'0',10));
      const item=(state.items||{})[priceId]||null;
      const qty=form.querySelector('input[name="amount"]');
      const button=form.querySelector('button[type="submit"]');
      if(item){
        form.dataset.cartItemId=String(item.item_id);
        if(qty)qty.value=String(item.amount);
        if(button){button.textContent='В корзине';button.classList.add('btn-in-cart');}
      }else{
        form.dataset.cartItemId='';
        if(button){button.textContent='В корзину';button.classList.remove('btn-in-cart');}
      }
      if(form.querySelector('[data-catalog-qty]'))syncCatalogQtyButton(form);
    });
  };
  const refreshCartSummary=async anchor=>{
    if(!cartSummary)return;
    const keepAnchor=anchor&&document.contains(anchor);
    const before=keepAnchor?anchor.getBoundingClientRect().top:null;
    const response=await fetch('cart.php?ajax=summary',{credentials:'same-origin',headers:{'Accept':'text/html'}});
    if(!response.ok)throw new Error('Не удалось обновить корзину.');
    cartSummary.innerHTML=await response.text();
    if(before!==null&&document.contains(anchor)){
      await new Promise(resolve=>requestAnimationFrame(()=>{
        const after=anchor.getBoundingClientRect().top;
        window.scrollBy(0,after-before);
        resolve();
      }));
    }
  };
  const request=async(params,anchor=null)=>{
    params.set('_ajax','1');
    const response=await fetch('cart.php',{method:'POST',credentials:'same-origin',headers:{'Accept':'application/json','Content-Type':'application/x-www-form-urlencoded;charset=UTF-8'},body:params.toString()});
    const data=await response.json();
    if(!response.ok||!data.ok)throw new Error(data.message||'Не удалось изменить корзину.');
    applyState(data);
    await refreshCartSummary(anchor);
    return data;
  };

  fetch('cart.php?ajax=state',{credentials:'same-origin',headers:{'Accept':'application/json'}})
    .then(response=>response.ok?response.json():Promise.reject())
    .then(data=>{if(data&&data.ok)applyState(data);})
    .catch(()=>{});

  licenseForms.forEach(form=>{
    const priceInput=form.querySelector('input[name="price_id"]');
    const qty=form.querySelector('input[name="amount"]');
    const csrf=form.querySelector('input[name="_csrf"]');
    let timer=0;
    const catalogControl=form.querySelector('[data-catalog-qty]');
    if(catalogControl){
      const minus=catalogControl.querySelector('[data-qty-minus]');
      const plus=catalogControl.querySelector('[data-qty-plus]');
      const changeAmount=delta=>{
        const current=Math.max(1,Math.min(999,parseInt(qty&&qty.value||'1',10)||1));
        const next=Math.max(1,Math.min(999,current+delta));
        if(qty){qty.value=String(next);qty.dispatchEvent(new Event('input',{bubbles:true}));}
        syncCatalogQtyButton(form);
      };
      plus&&plus.addEventListener('click',()=>changeAmount(1));
      minus&&minus.addEventListener('click',()=>{
        if(!qty)return;
        const current=Math.max(1,Math.min(999,parseInt(qty.value||'1',10)||1));
        if(current>1){changeAmount(-1);return;}
        if(!form.dataset.cartItemId)return;
        clearTimeout(timer);
        const params=new URLSearchParams();
        params.set('_csrf',csrf?csrf.value:'');
        params.set('action','remove');
        params.set('item_id',form.dataset.cartItemId);
        request(params,form).then(()=>{qty.value='1';syncCatalogQtyButton(form);}).catch(()=>{});
      });
      qty&&qty.addEventListener('input',()=>syncCatalogQtyButton(form));
      syncCatalogQtyButton(form);
    }

    form.addEventListener('submit',event=>{
      event.preventDefault();
      if(form.dataset.cartItemId)return;
      const amount=Math.max(1,Math.min(999,parseInt(qty&&qty.value||'1',10)||1));
      if(qty)qty.value=String(amount);
      const params=new URLSearchParams();
      params.set('_csrf',csrf?csrf.value:'');
      params.set('action','add');
      params.set('price_id',priceInput?priceInput.value:'0');
      params.set('amount',String(amount));
      request(params,form).catch(()=>{});
    });

    if(qty){
      qty.addEventListener('input',()=>{
        if(!form.dataset.cartItemId)return;
        clearTimeout(timer);
        timer=setTimeout(()=>{
          const amount=parseInt(qty.value||'0',10);
          if(!Number.isFinite(amount)||amount<1||amount>999)return;
          const params=new URLSearchParams();
          params.set('_csrf',csrf?csrf.value:'');
          params.set('action','update');
          params.set('item_id',form.dataset.cartItemId);
          params.set('amount',String(amount));
          request(params,form).catch(()=>{});
        },250);
      });
      qty.addEventListener('change',()=>{
        if(!form.dataset.cartItemId)return;
        const amount=Math.max(1,Math.min(999,parseInt(qty.value||'1',10)||1));
        qty.value=String(amount);
      });
    }
  });
});
