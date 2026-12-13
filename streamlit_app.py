"""Streamlit passes encrypted connection metadata. Images stay in the browsers."""
from pathlib import Path
import streamlit as st
from signals import Rendezvous

ROOT = Path(__file__).resolve().parent
st.set_page_config(page_title="TaxLens · 휴대폰 연결", page_icon="📲", initial_sidebar_state="collapsed")


@st.cache_resource
def service():
    return Rendezvous()


def read(name):
    return (ROOT / name).read_text(encoding="utf-8")


def exchange():
    req = st.session_state["connector"].exchange
    st.session_state["reply"] = service().exchange(req)


# The guide runs inside the component's own shadow root. Its weights arrive from
# the paired desktop over the data channel. There is no upload widget or endpoint.
camera = st.components.v2.component(
    "taxlens_mobile",
    html=read("camera.html").replace("__GUIDE_PANEL__", read("guide_panel.html")).replace("__LIVE_PANEL__", read("live_panel.html")),
    css="\n".join(read(name) for name in ("camera.css","guide.css","pieces.css","live.css")),
    js="\n".join(read(name) for name in ("peer.js", "guide_core.js", "guide_ui.js", "pieces.js", "live.js", "camera.js")),
)
camera(key="connector", data=st.session_state.get("reply", {}), on_exchange_change=exchange)
