import streamlit as st
from pathlib import Path
import json, shutil
from engine.trends import scan, suggest_five
from engine.pipeline import make_video_package
from engine.llm import ollama_available
from engine.utils import ensure_dir

st.set_page_config(page_title="Aethex Video Factory", page_icon="🎬", layout="wide")

st.markdown("""
<style>
.block-container{max-width:1200px;padding-top:1.6rem}
h1{letter-spacing:-0.03em}
div[data-testid="stMetricValue"]{font-size:1.45rem}
</style>
""", unsafe_allow_html=True)

st.title("🎬 Aethex Video Factory")
st.caption("Trend → 5 ideas → script → voice → long video → 2–3 Shorts → ready package")

with st.sidebar:
    st.header("Engine")
    niche=st.text_input("Niche", "personal finance and wealth building")
    geo=st.selectbox("Market", ["US","GB","CA","AU","PK"], index=0)
    model=st.text_input("Ollama model", "qwen3:4b")
    voice=st.selectbox("Voice", ["am_michael","am_adam","af_heart","bf_emma","bm_george"])
    use_commons=st.checkbox("Use Wikimedia Commons visuals", True)
    st.caption("Ollama: " + ("✅ running" if ollama_available() else "⚠️ not detected"))

st.subheader("1. Find current opportunities")
if st.button("🔎 Scan trends & suggest 5 videos", type="primary", use_container_width=True):
    with st.spinner("Scanning Google News, Google Trends and recent YouTube search signals..."):
        data=scan(niche,geo)
        ideas=suggest_five(data,model=model)
        st.session_state["scan"]=data
        st.session_state["ideas"]=ideas

ideas=st.session_state.get("ideas",[])
if ideas:
    st.subheader("2. Pick a video")
    for i,idea in enumerate(ideas):
        with st.container(border=True):
            c1,c2=st.columns([5,1])
            with c1:
                st.markdown(f"### {i+1}. {idea['title']}")
                st.write(idea.get("hook",""))
                st.caption(idea.get("why_now",""))
            with c2:
                st.metric("Score", idea.get("score","—"))
                if st.button("Select",key=f"sel{i}",use_container_width=True):
                    st.session_state["selected"]=i

if "selected" in st.session_state and ideas:
    idx=st.session_state["selected"]
    idea=ideas[idx]
    st.divider()
    st.subheader("3. Generate complete package")
    st.info(f"Selected: **{idea['title']}**")
    duration=st.slider("Maximum video length", min_value=0.5, max_value=30.0, value=8.0, step=0.5,
                       help="30 seconds to 30 minutes")
    shorts_count=st.selectbox("Shorts from this video", [2,3], index=1)

    presenter=st.file_uploader("Optional presenter/character PNG", type=["png","webp","jpg","jpeg"])
    presenter_path=None
    if presenter:
        up=ensure_dir("uploads")
        presenter_path=str(up/presenter.name)
        Path(presenter_path).write_bytes(presenter.getbuffer())

    if st.button("🚀 Generate everything", type="primary", use_container_width=True):
        if not ollama_available():
            st.error("Ollama is not running. Run SETUP_WINDOWS.bat once, then start Ollama and retry.")
        else:
            prog=st.progress(5,"Writing script and building scenes...")
            try:
                result=make_video_package(
                    idea,duration,model=model,voice=voice,shorts_count=shorts_count,
                    presenter_path=presenter_path,use_commons=use_commons
                )
                prog.progress(100,"Complete")
                st.success("Ready-made package generated.")
                st.video(result["long_video"])
                st.write("**Long video:**", result["long_video"])
                st.write("**Script:**", result["script"])
                if result["shorts"]:
                    st.markdown("#### Shorts")
                    for p in result["shorts"]:
                        st.video(p)
                st.code(result["folder"], language=None)
            except Exception as e:
                st.error(str(e))

st.divider()
st.caption("Finance safety: the engine never invents current figures on purpose; [VERIFY CURRENT DATA] markers must be checked before publishing.")
