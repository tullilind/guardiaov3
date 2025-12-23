// Arquivo: layout.js

// 1. Definição do HTML do Cabeçalho (Navbar)
const headerHTML = `
    <nav class="bg-surface dark:bg-surface-dark border-b border-slate-200 dark:border-slate-700 sticky top-0 z-50">
        <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div class="flex justify-between h-16">
                
                <div class="flex">
                    <div class="flex-shrink-0 flex items-center gap-2 mr-8 cursor-pointer" onclick="window.location.href='dashboard.html'">
                        <div class="flex h-8 w-8 items-center justify-center rounded bg-primary/10 text-primary">
                            <span class="material-symbols-outlined text-[20px]">science</span>
                        </div>
                        <span class="text-xl font-bold tracking-tight">Bioteste <span class="text-primary text-xs font-bold uppercase">Solus</span></span>
                    </div>

                    <div class="hidden md:flex md:space-x-1" id="desktop-menu-links">
                        </div>
                </div>

                <div class="flex items-center">
                    <div class="hidden md:flex items-center gap-3">
                        <div class="text-right">
                            <p id="headerUserName" class="text-sm font-bold leading-none text-slate-700 dark:text-white">Carregando...</p>
                            <p class="text-xs text-primary font-medium">Online</p>
                        </div>
                        <div class="h-9 w-9 bg-primary/10 rounded-full flex items-center justify-center text-primary font-bold">
                            <span class="material-symbols-outlined text-sm">person</span>
                        </div>
                        <button onclick="logout()" class="ml-2 p-2 text-slate-400 hover:text-red-500 transition-colors" title="Sair">
                            <span class="material-symbols-outlined">logout</span>
                        </button>
                    </div>

                    <div class="-mr-2 flex items-center md:hidden">
                        <button onclick="toggleMobileMenu()" class="inline-flex items-center justify-center p-2 rounded-md text-slate-400 hover:text-slate-500 hover:bg-slate-100 focus:outline-none">
                            <span class="material-symbols-outlined">menu</span>
                        </button>
                    </div>
                </div>
            </div>
        </div>

        <div class="md:hidden hidden bg-white dark:bg-surface-dark border-t border-slate-100" id="mobile-menu">
            <div class="pt-2 pb-3 space-y-1 px-4" id="mobile-menu-links">
                </div>
            <div class="px-4 py-3 border-t border-slate-100">
                 <button onclick="logout()" class="w-full text-left flex items-center gap-2 text-red-500 font-bold">
                    <span class="material-symbols-outlined">logout</span> Sair do Sistema
                 </button>
            </div>
        </div>
    </nav>
`;

// 2. Definição do HTML do Rodapé
const footerHTML = `
    <footer class="bg-white dark:bg-surface-dark border-t border-slate-200 dark:border-slate-700 py-6 mt-auto">
        <div class="max-w-7xl mx-auto px-4 text-center text-xs text-slate-400">
            &copy; 2025 Sistema Bioteste Solus. Todos os direitos reservados.
        </div>
    </footer>
`;

// 3. Lista de Menus (Fácil de editar no futuro)
const menuItems = [
    { name: 'Dashboard', href: 'dashboard.html' },
    { name: 'Análise Avançada', href: 'analise_avancada.html' },
    { name: 'Relatórios', href: 'relatorios.html' },
    { name: 'Exportar Dados', href: 'exportar.html' },
    { name: 'Configurações', href: 'configuracoes.html' }
];

// 4. Função Principal que Renderiza tudo
function renderLayout() {
    // Injetar Header e Footer nos elementos placeholders
    const headerPlaceholder = document.getElementById('app-header');
    const footerPlaceholder = document.getElementById('app-footer');

    if (headerPlaceholder) headerPlaceholder.innerHTML = headerHTML;
    if (footerPlaceholder) footerPlaceholder.innerHTML = footerHTML;

    // Detectar página atual para destacar o menu
    const currentPage = window.location.pathname.split("/").pop() || 'dashboard.html';

    // Gerar Links Desktop
    const desktopContainer = document.getElementById('desktop-menu-links');
    const mobileContainer = document.getElementById('mobile-menu-links');

    if (desktopContainer && mobileContainer) {
        menuItems.forEach(item => {
            const isActive = item.href === currentPage;
            
            // Desktop Link
            const desktopClass = isActive 
                ? 'inline-flex items-center px-3 pt-1 border-b-2 border-primary text-sm font-bold text-primary'
                : 'inline-flex items-center px-3 pt-1 border-b-2 border-transparent text-sm font-medium text-slate-500 hover:text-slate-700 hover:border-slate-300 transition-colors';
            
            desktopContainer.innerHTML += `<a href="${item.href}" class="${desktopClass}">${item.name}</a>`;

            // Mobile Link
            const mobileClass = isActive
                ? 'block pl-3 pr-4 py-2 border-l-4 border-primary text-base font-bold text-primary bg-primary/5 rounded-r-md'
                : 'block pl-3 pr-4 py-2 border-l-4 border-transparent text-base font-medium text-slate-600 hover:bg-slate-50 hover:border-slate-300 rounded-r-md';
            
            mobileContainer.innerHTML += `<a href="${item.href}" class="${mobileClass}">${item.name}</a>`;
        });
    }

    // Carregar Dados do Usuário (Nome)
    const userData = localStorage.getItem('bioteste_user');
    if (userData) {
        try {
            const user = JSON.parse(userData);
            const nameEl = document.getElementById('headerUserName');
            if (nameEl) nameEl.innerText = user.nome || "Usuário";
        } catch (e) {
            console.error("Erro user data");
        }
    } else {
        // Se não estiver logado e tentar acessar página interna, chuta pro login
        // (Não fazemos isso se for a página de login/index)
        if (currentPage !== 'index.html' && currentPage !== '') {
            window.location.href = 'index.html';
        }
    }
}

// 5. Funções Globais (Logout e Menu Mobile)
window.toggleMobileMenu = function() {
    const menu = document.getElementById('mobile-menu');
    menu.classList.toggle('hidden');
}

window.logout = function() {
    if(confirm('Deseja realmente sair do sistema?')) {
        localStorage.removeItem('bioteste_user');
        localStorage.removeItem('auth_token');
        window.location.href = 'index.html';
    }
}

// Executar assim que o script carregar
document.addEventListener('DOMContentLoaded', renderLayout);