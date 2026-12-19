export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.2"
  }
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      accounts: {
        Row: {
          account_type: string
          created_at: string
          currency_code: string
          id: string
          is_active: boolean
          is_shared: boolean
          name: string
          opening_balance: number
          owner_user_id: string | null
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          account_type: string
          created_at?: string
          currency_code?: string
          id?: string
          is_active?: boolean
          is_shared: boolean
          name: string
          opening_balance?: number
          owner_user_id?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          account_type?: string
          created_at?: string
          currency_code?: string
          id?: string
          is_active?: boolean
          is_shared?: boolean
          name?: string
          opening_balance?: number
          owner_user_id?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "accounts_owner_user_id_fkey"
            columns: ["owner_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "accounts_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_drafts: {
        Row: {
          created_at: string
          created_by: string
          expires_at: string
          id: string
          input_type: string
          parsed_payload: Json | null
          raw_text: string | null
          status: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          expires_at?: string
          id?: string
          input_type: string
          parsed_payload?: Json | null
          raw_text?: string | null
          status?: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          created_by?: string
          expires_at?: string
          id?: string
          input_type?: string
          parsed_payload?: Json | null
          raw_text?: string | null
          status?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_drafts_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_drafts_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      budgets: {
        Row: {
          account_id: string | null
          amount: number
          category_id: string
          created_at: string
          created_by: string
          id: string
          period_end: string
          period_start: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          account_id?: string | null
          amount: number
          category_id: string
          created_at?: string
          created_by: string
          id?: string
          period_end: string
          period_start: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          account_id?: string | null
          amount?: number
          category_id?: string
          created_at?: string
          created_by?: string
          id?: string
          period_end?: string
          period_start?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "budgets_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "budgets_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "budgets_workspace_id_account_id_fkey"
            columns: ["workspace_id", "account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "budgets_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cash_closings: {
        Row: {
          account_id: string
          cash_in: number
          cash_out: number
          closing_date: string
          counted_cash: number
          created_at: string
          created_by: string
          difference: number
          expected_cash: number
          id: string
          note: string | null
          opening_cash: number
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          account_id: string
          cash_in: number
          cash_out: number
          closing_date: string
          counted_cash: number
          created_at?: string
          created_by: string
          difference: number
          expected_cash: number
          id?: string
          note?: string | null
          opening_cash: number
          updated_at?: string
          workspace_id: string
        }
        Update: {
          account_id?: string
          cash_in?: number
          cash_out?: number
          closing_date?: string
          counted_cash?: number
          created_at?: string
          created_by?: string
          difference?: number
          expected_cash?: number
          id?: string
          note?: string | null
          opening_cash?: number
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cash_closings_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_closings_workspace_id_account_id_fkey"
            columns: ["workspace_id", "account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "cash_closings_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      categories: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          mode: string
          name: string
          transaction_type: string
          updated_at: string
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          mode: string
          name: string
          transaction_type: string
          updated_at?: string
          workspace_id?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          mode?: string
          name?: string
          transaction_type?: string
          updated_at?: string
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "categories_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      grocery_items: {
        Row: {
          actual_price: number | null
          added_by: string
          brand: string | null
          created_at: string
          estimated_price: number | null
          id: string
          list_id: string
          name: string
          note: string | null
          quantity: number
          status: string
          substitute_name: string | null
          unit: string | null
          updated_at: string
          updated_by: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          actual_price?: number | null
          added_by: string
          brand?: string | null
          created_at?: string
          estimated_price?: number | null
          id?: string
          list_id: string
          name: string
          note?: string | null
          quantity?: number
          status?: string
          substitute_name?: string | null
          unit?: string | null
          updated_at?: string
          updated_by: string
          workspace_id: string
        }
        Update: {
          actual_price?: number | null
          added_by?: string
          brand?: string | null
          created_at?: string
          estimated_price?: number | null
          id?: string
          list_id?: string
          name?: string
          note?: string | null
          quantity?: number
          status?: string
          substitute_name?: string | null
          unit?: string | null
          updated_at?: string
          updated_by?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "grocery_items_added_by_fkey"
            columns: ["added_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "grocery_items_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "grocery_items_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "grocery_items_workspace_id_list_id_fkey"
            columns: ["workspace_id", "list_id"]
            isOneToOne: false
            referencedRelation: "grocery_lists"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      grocery_lists: {
        Row: {
          assigned_to: string | null
          created_at: string
          created_by: string
          id: string
          name: string
          status: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          assigned_to?: string | null
          created_at?: string
          created_by: string
          id?: string
          name: string
          status?: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          assigned_to?: string | null
          created_at?: string
          created_by?: string
          id?: string
          name?: string
          status?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "grocery_lists_assigned_to_fkey"
            columns: ["assigned_to"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "grocery_lists_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "grocery_lists_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      products: {
        Row: {
          avg_unit_cost: number
          created_at: string
          current_qty: number
          id: string
          is_active: boolean
          name: string
          reorder_level: number
          selling_price: number
          unit: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          avg_unit_cost?: number
          created_at?: string
          current_qty?: number
          id?: string
          is_active?: boolean
          name: string
          reorder_level?: number
          selling_price?: number
          unit?: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          avg_unit_cost?: number
          created_at?: string
          current_qty?: number
          id?: string
          is_active?: boolean
          name?: string
          reorder_level?: number
          selling_price?: number
          unit?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "products_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          display_name: string
          id: string
          preferred_language: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          display_name: string
          id: string
          preferred_language?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          display_name?: string
          id?: string
          preferred_language?: string
          updated_at?: string
        }
        Relationships: []
      }
      purchase_items: {
        Row: {
          created_at: string
          id: string
          name: string
          product_id: string | null
          quantity: number
          transaction_id: string
          unit: string
          unit_price: number
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
          product_id?: string | null
          quantity: number
          transaction_id: string
          unit?: string
          unit_price: number
          updated_at?: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          product_id?: string | null
          quantity?: number
          transaction_id?: string
          unit?: string
          unit_price?: number
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "purchase_items_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_items_workspace_id_product_id_fkey"
            columns: ["workspace_id", "product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "purchase_items_workspace_id_transaction_id_fkey"
            columns: ["workspace_id", "transaction_id"]
            isOneToOne: false
            referencedRelation: "transactions"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      receipts: {
        Row: {
          created_at: string
          extracted_payload: Json | null
          file_hash: string | null
          id: string
          processing_status: string
          storage_path: string
          updated_at: string
          uploaded_by: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          extracted_payload?: Json | null
          file_hash?: string | null
          id?: string
          processing_status?: string
          storage_path: string
          updated_at?: string
          uploaded_by: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          extracted_payload?: Json | null
          file_hash?: string | null
          id?: string
          processing_status?: string
          storage_path?: string
          updated_at?: string
          uploaded_by?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "receipts_uploaded_by_fkey"
            columns: ["uploaded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "receipts_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      recurring_items: {
        Row: {
          amount: number
          category_id: string
          created_at: string
          created_by: string
          frequency: string
          id: string
          is_active: boolean
          next_due_date: string
          title: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          category_id: string
          created_at?: string
          created_by: string
          frequency: string
          id?: string
          is_active?: boolean
          next_due_date: string
          title: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          amount?: number
          category_id?: string
          created_at?: string
          created_by?: string
          frequency?: string
          id?: string
          is_active?: boolean
          next_due_date?: string
          title?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "recurring_items_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recurring_items_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recurring_items_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      sale_items: {
        Row: {
          created_at: string
          id: string
          name: string
          product_id: string | null
          quantity: number
          transaction_id: string
          unit: string
          unit_cost: number | null
          unit_price: number
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
          product_id?: string | null
          quantity: number
          transaction_id: string
          unit?: string
          unit_cost?: number | null
          unit_price: number
          updated_at?: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          product_id?: string | null
          quantity?: number
          transaction_id?: string
          unit?: string
          unit_cost?: number | null
          unit_price?: number
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sale_items_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sale_items_workspace_id_product_id_fkey"
            columns: ["workspace_id", "product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "sale_items_workspace_id_transaction_id_fkey"
            columns: ["workspace_id", "transaction_id"]
            isOneToOne: false
            referencedRelation: "transactions"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      shopping_trips: {
        Row: {
          actual_total: number | null
          completed_at: string | null
          created_at: string
          estimated_total: number | null
          id: string
          list_id: string
          payment_account_id: string | null
          receipt_id: string | null
          shopper_id: string
          status: string
          transaction_id: string | null
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          actual_total?: number | null
          completed_at?: string | null
          created_at?: string
          estimated_total?: number | null
          id?: string
          list_id: string
          payment_account_id?: string | null
          receipt_id?: string | null
          shopper_id: string
          status?: string
          transaction_id?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          actual_total?: number | null
          completed_at?: string | null
          created_at?: string
          estimated_total?: number | null
          id?: string
          list_id?: string
          payment_account_id?: string | null
          receipt_id?: string | null
          shopper_id?: string
          status?: string
          transaction_id?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "shopping_trips_shopper_id_fkey"
            columns: ["shopper_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shopping_trips_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shopping_trips_workspace_id_list_id_fkey"
            columns: ["workspace_id", "list_id"]
            isOneToOne: false
            referencedRelation: "grocery_lists"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "shopping_trips_workspace_id_payment_account_id_fkey"
            columns: ["workspace_id", "payment_account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "shopping_trips_workspace_id_receipt_id_fkey"
            columns: ["workspace_id", "receipt_id"]
            isOneToOne: false
            referencedRelation: "receipts"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "shopping_trips_workspace_id_transaction_id_fkey"
            columns: ["workspace_id", "transaction_id"]
            isOneToOne: false
            referencedRelation: "transactions"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      stock_movements: {
        Row: {
          client_request_id: string | null
          created_at: string
          created_by: string
          id: string
          movement_type: string
          occurred_at: string
          product_id: string
          quantity: number
          transaction_id: string | null
          unit_cost: number | null
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          client_request_id?: string | null
          created_at?: string
          created_by: string
          id?: string
          movement_type: string
          occurred_at?: string
          product_id: string
          quantity: number
          transaction_id?: string | null
          unit_cost?: number | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          client_request_id?: string | null
          created_at?: string
          created_by?: string
          id?: string
          movement_type?: string
          occurred_at?: string
          product_id?: string
          quantity?: number
          transaction_id?: string | null
          unit_cost?: number | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "stock_movements_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_workspace_id_product_id_fkey"
            columns: ["workspace_id", "product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "stock_movements_workspace_id_transaction_id_fkey"
            columns: ["workspace_id", "transaction_id"]
            isOneToOne: false
            referencedRelation: "transactions"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      transaction_audit: {
        Row: {
          changed_at: string
          changed_by: string | null
          id: string
          new_data: NonNullable<Json>
          old_data: NonNullable<Json>
          transaction_id: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          changed_at?: string
          changed_by?: string | null
          id?: string
          new_data: NonNullable<Json>
          old_data: NonNullable<Json>
          transaction_id: string
          workspace_id: string
        }
        Update: {
          changed_at?: string
          changed_by?: string | null
          id?: string
          new_data?: NonNullable<Json>
          old_data?: NonNullable<Json>
          transaction_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "transaction_audit_changed_by_fkey"
            columns: ["changed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transaction_audit_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transaction_audit_workspace_id_transaction_id_fkey"
            columns: ["workspace_id", "transaction_id"]
            isOneToOne: false
            referencedRelation: "transactions"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      transaction_payments: {
        Row: {
          account_id: string
          amount: number
          client_request_id: string | null
          created_at: string
          id: string
          method: string
          paid_at: string
          transaction_id: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          account_id: string
          amount: number
          client_request_id?: string | null
          created_at?: string
          id?: string
          method: string
          paid_at?: string
          transaction_id: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          account_id?: string
          amount?: number
          client_request_id?: string | null
          created_at?: string
          id?: string
          method?: string
          paid_at?: string
          transaction_id?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "transaction_payments_workspace_id_account_id_fkey"
            columns: ["workspace_id", "account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "transaction_payments_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transaction_payments_workspace_id_transaction_id_fkey"
            columns: ["workspace_id", "transaction_id"]
            isOneToOne: false
            referencedRelation: "transactions"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      transactions: {
        Row: {
          account_id: string | null
          ai_draft_id: string | null
          amount: number
          category_id: string | null
          client_request_id: string
          created_at: string
          created_by: string
          currency_code: string
          description: string | null
          id: string
          occurred_at: string
          party_name: string | null
          payment_status: string | null
          receipt_id: string | null
          source: string
          status: string
          to_account_id: string | null
          type: string
          updated_at: string
          visibility: string
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          account_id?: string | null
          ai_draft_id?: string | null
          amount: number
          category_id?: string | null
          client_request_id: string
          created_at?: string
          created_by: string
          currency_code?: string
          description?: string | null
          id?: string
          occurred_at?: string
          party_name?: string | null
          payment_status?: string | null
          receipt_id?: string | null
          source?: string
          status?: string
          to_account_id?: string | null
          type: string
          updated_at?: string
          visibility?: string
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
          workspace_id: string
        }
        Update: {
          account_id?: string | null
          ai_draft_id?: string | null
          amount?: number
          category_id?: string | null
          client_request_id?: string
          created_at?: string
          created_by?: string
          currency_code?: string
          description?: string | null
          id?: string
          occurred_at?: string
          party_name?: string | null
          payment_status?: string | null
          receipt_id?: string | null
          source?: string
          status?: string
          to_account_id?: string | null
          type?: string
          updated_at?: string
          visibility?: string
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "transactions_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transactions_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transactions_voided_by_fkey"
            columns: ["voided_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transactions_workspace_id_account_id_fkey"
            columns: ["workspace_id", "account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "transactions_workspace_id_ai_draft_id_fkey"
            columns: ["workspace_id", "ai_draft_id"]
            isOneToOne: false
            referencedRelation: "ai_drafts"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "transactions_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transactions_workspace_id_receipt_id_fkey"
            columns: ["workspace_id", "receipt_id"]
            isOneToOne: false
            referencedRelation: "receipts"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "transactions_workspace_id_to_account_id_fkey"
            columns: ["workspace_id", "to_account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      workspace_join_codes: {
        Row: {
          code: string
          created_at: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          code?: string
          created_at?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "workspace_join_codes_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: true
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      workspace_members: {
        Row: {
          created_at: string
          id: string
          joined_at: string
          role: string
          status: string
          updated_at: string
          user_id: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          joined_at?: string
          role: string
          status?: string
          updated_at?: string
          user_id: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          id?: string
          joined_at?: string
          role?: string
          status?: string
          updated_at?: string
          user_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "workspace_members_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workspace_members_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      workspaces: {
        Row: {
          created_at: string
          currency_code: string
          id: string
          name: string
          owner_id: string
          type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          currency_code?: string
          id?: string
          name: string
          owner_id: string
          type: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          currency_code?: string
          id?: string
          name?: string
          owner_id?: string
          type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "workspaces_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      add_payment: {
        Args: {
          p_account_id: string
          p_amount: number
          p_client_request_id: string
          p_method: string
          p_transaction_id: string
        }
        Returns: Json
      }
      adjust_stock: {
        Args: {
          p_client_request_id: string
          p_product_id: string
          p_quantity: number
          p_unit_cost: number
        }
        Returns: Json
      }
      complete_shopping_trip: {
        Args: {
          p_account_id: string
          p_actual_total: number
          p_client_request_id: string
          p_items: Json
          p_list_id: string
          p_receipt_id: string
        }
        Returns: Json
      }
      confirm_ai_draft: {
        Args: { p_draft_id: string; p_items: Json }
        Returns: Json
      }
      create_operating_expense: {
        Args: {
          p_amount: number
          p_category_id: string
          p_client_request_id: string
          p_description: string
          p_occurred_at: string
          p_party_name: string
          p_payments: Json
          p_workspace_id: string
        }
        Returns: Json
      }
      create_purchase: {
        Args: {
          p_amount: number
          p_client_request_id: string
          p_description: string
          p_items: Json
          p_occurred_at: string
          p_party_name: string
          p_payments: Json
          p_workspace_id: string
        }
        Returns: Json
      }
      create_sale: {
        Args: {
          p_amount: number
          p_client_request_id: string
          p_description: string
          p_items: Json
          p_occurred_at: string
          p_party_name: string
          p_payments: Json
          p_workspace_id: string
        }
        Returns: Json
      }
      create_transaction: {
        Args: {
          p_account_id: string
          p_amount: number
          p_category_id: string
          p_client_request_id: string
          p_description: string
          p_occurred_at: string
          p_to_account_id: string
          p_type: string
          p_visibility: string
          p_workspace_id: string
        }
        Returns: Json
      }
      create_workspace: {
        Args: { p_name: string; p_type: string }
        Returns: Json
      }
      find_duplicate_receipt: {
        Args: { p_file_hash: string; p_workspace_id: string }
        Returns: Json
      }
      get_account_balances: { Args: { p_workspace_id: string }; Returns: Json }
      get_business_summary: {
        Args: { p_from: string; p_to: string; p_workspace_id: string }
        Returns: Json
      }
      get_cash_closing: {
        Args: { p_account_id: string; p_date: string }
        Returns: Json
      }
      get_home_summary: {
        Args: { p_from: string; p_to: string; p_workspace_id: string }
        Returns: Json
      }
      join_workspace: { Args: { p_code: string }; Returns: Json }
      remove_member: {
        Args: { p_user_id: string; p_workspace_id: string }
        Returns: Json
      }
      save_cash_closing: {
        Args: {
          p_account_id: string
          p_counted_cash: number
          p_date: string
          p_note: string
        }
        Returns: Json
      }
      set_member_role: {
        Args: { p_role: string; p_user_id: string; p_workspace_id: string }
        Returns: Json
      }
      set_opening_balance: {
        Args: { p_account_id: string; p_amount: number }
        Returns: Json
      }
      update_transaction: {
        Args: {
          p_amount: number
          p_category_id: string
          p_description: string
          p_id: string
          p_occurred_at: string
        }
        Returns: Json
      }
      void_business_transaction: {
        Args: { p_id: string; p_reason: string }
        Returns: Json
      }
      void_transaction: {
        Args: { p_id: string; p_reason: string }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {},
  },
} as const
